# Verificación cruzada: publicado vs. ogs vs. cSlope

Generado: 2026-11-28T13:42:51-03:00 · harness v1 · casos: `verification/cases` (182 casos, 376 checks)

## Motores

- **ogs**: binario `target/release/ogs` · versión: ogs-core 0.6.0
- **cSlope**: cslope 0.1.0 · motor 0.1.0+a80f9a024954 · esquema 0.1.0 · Python 3.13.14

## Resumen

| motor | OK | FALLA | sin dato | no convergido |
|---|---:|---:|---:|---:|
| ogs | 376 | 0 | 0 | 0 |
| cSlope | 358 | 0 | 17 | 1 |

cSlope reproduce el valor publicado dentro de tolerancia en **358/376** checks.

## Tabla

| caso | método | tipo | publicado | ogs | err ogs % | cSlope | err cSlope % | tol % | estado |
|---|---|---|---:|---:|---:|---:|---:|---:|---|
| COMPOUND-D | morgenstern_price | search | 1.8400 | 1.8858 | +2.49 | — | — | 3.45 | OK · cSlope sin dato |
| HAM1 | bishop | fixed | 1.1530 | 1.1502 | -0.24 | 1.1518 | -0.10 | 0.50 | OK |
| HAM1 | spencer | fixed | 1.1520 | 1.1521 | +0.00 | 1.1530 | +0.09 | 0.50 | OK |
| ROCPLANE-R0 | spencer | fixed | 0.8184 | 0.8184 | -0.00 | — | — | 0.00 | OK · cSlope sin dato |
| ROCPLANE-R0 | morgenstern_price | fixed | 0.8184 | 0.8184 | -0.00 | — | — | 0.00 | OK · cSlope sin dato |
| ROCPLANE-R0 | janbu_simplified | fixed | 0.8184 | 0.8184 | -0.00 | — | — | 0.00 | OK · cSlope sin dato |
| ROCPLANE-R0 | janbu_corrected | fixed | 0.8184 | 0.8184 | -0.00 | — | — | 0.00 | OK · cSlope sin dato |
| ROCPLANE-R1-kh0 | spencer | fixed | 1.2355 | 1.2355 | +0.00 | — | — | 0.00 | OK · cSlope sin dato |
| ROCPLANE-R1-kh0 | morgenstern_price | fixed | 1.2355 | 1.2355 | +0.00 | — | — | 0.00 | OK · cSlope sin dato |
| ROCPLANE-R1-kh0 | janbu_simplified | fixed | 1.2355 | 1.2355 | +0.00 | — | — | 0.00 | OK · cSlope sin dato |
| ROCPLANE-R1-kh0 | janbu_corrected | fixed | 1.2355 | 1.2355 | +0.00 | — | — | 0.00 | OK · cSlope sin dato |
| ROCPLANE-R1-roca | spencer | fixed | 3.2544 | 3.2544 | +0.00 | — | — | 0.00 | OK · cSlope sin dato |
| ROCPLANE-R1-roca | morgenstern_price | fixed | 3.2544 | 3.2544 | +0.00 | — | — | 0.00 | OK · cSlope sin dato |
| ROCPLANE-R1-roca | janbu_simplified | fixed | 3.2544 | 3.2544 | +0.00 | — | — | 0.00 | OK · cSlope sin dato |
| ROCPLANE-R1-roca | janbu_corrected | fixed | 3.2544 | 3.2544 | +0.00 | — | — | 0.00 | OK · cSlope sin dato |
| ROCPLANE-R1 | spencer | fixed | 1.0655 | 1.0655 | +0.00 | — | — | 0.00 | OK · cSlope sin dato |
| ROCPLANE-R1 | morgenstern_price | fixed | 1.0655 | 1.0655 | +0.00 | — | — | 0.00 | OK · cSlope sin dato |
| ROCPLANE-R1 | janbu_simplified | fixed | 1.0655 | 1.0655 | +0.00 | — | — | 0.00 | OK · cSlope sin dato |
| ROCPLANE-R1 | janbu_corrected | fixed | 1.0655 | 1.0655 | +0.00 | — | — | 0.00 | OK · cSlope sin dato |
| V001-nc | spencer | search | 1.3860 | 1.3839 | -0.15 | 1.3837 | -0.16 | 2.04 | OK |
| V001 | bishop | search | 1.4090 | 1.4044 | -0.32 | 1.4041 | -0.35 | 2.04 | OK |
| V001 | morgenstern_price | search | 1.4140 | 1.4013 | -0.90 | 1.4010 | -0.92 | 2.04 | OK |
| V001 | bishop | search | 1.4170 | 1.4044 | -0.89 | 1.4041 | -0.91 | 2.04 | OK |
| V001 | morgenstern_price | search | 1.4140 | 1.4013 | -0.90 | 1.4010 | -0.92 | 2.04 | OK |
| V002 | bishop | search | 0.4200 | 0.4193 | -0.17 | 0.4192 | -0.18 | 3.19 | OK |
| V003 | bishop | search | 1.1180 | 1.1141 | -0.35 | 1.1130 | -0.44 | 2.04 | OK |
| V003 | spencer | search | 1.1180 | 1.1148 | -0.29 | 1.1138 | -0.38 | 2.04 | OK |
| V003 | janbu_corrected | search | 1.1310 | 1.1307 | -0.02 | 1.1289 | -0.18 | 2.04 | OK |
| V003 | bishop | search | 1.1120 | 1.1141 | +0.19 | 1.1130 | +0.09 | 2.04 | OK |
| V004a | spencer | search | 2.7940 | 2.8026 | +0.31 | 2.8020 | +0.28 | 2.02 | OK |
| V004a | janbu_simplified | search | 2.6620 | 2.6863 | +0.91 | 2.6762 | +0.53 | 2.02 | OK |
| V004b | janbu_simplified | search | 2.6100 | 2.6111 | +0.04 | 2.6089 | -0.04 | 2.19 | OK |
| V004b | spencer | search | 2.6960 | 2.6672 | -1.07 | 2.6678 | -1.05 | 2.02 | OK |
| V005 | bishop | search | 2.5000 | 2.5102 | +0.41 | 2.5058 | +0.23 | 2.20 | OK |
| V005 | spencer | search | 2.5000 | 2.5102 | +0.41 | 2.5058 | +0.23 | 2.20 | OK |
| V006 | spencer | fixed | 1.3510 | 1.3520 | +0.07 | 1.3520 | +0.07 | 1.04 | OK |
| V006 | janbu_simplified | fixed | 1.3510 | 1.3520 | +0.07 | 1.3520 | +0.07 | 1.04 | OK |
| V007a | janbu_simplified | fixed | 1.4690 | 1.4686 | -0.02 | 1.4683 | -0.04 | 1.03 | OK |
| V007b | janbu_simplified | search | 0.9570 | 0.9554 | -0.17 | 0.9553 | -0.18 | 2.05 | OK |
| V007b | spencer | search | 0.9810 | 0.9776 | -0.34 | 0.9776 | -0.35 | 2.05 | OK |
| V007c | janbu_simplified | search | 1.2910 | 1.2903 | -0.05 | 1.2901 | -0.07 | 2.04 | OK |
| V008a | spencer | search | 1.5360 | 1.5190 | -1.11 | 1.5188 | -1.12 | 2.03 | OK |
| V008b | spencer | search | 1.3660 | 1.3648 | -0.09 | 1.3647 | -0.10 | 2.04 | OK |
| V010 | morgenstern_price | fixed | 1.1710 | 1.1646 | -0.55 | 1.1627 | -0.71 | 2.04 | OK |
| V010 | bishop | fixed | 1.1700 | 1.1658 | -0.36 | 1.1640 | -0.51 | 2.43 | OK |
| V010b | bishop | fixed | 1.1500 | 1.1590 | +0.78 | 1.1588 | +0.76 | 2.43 | OK |
| V011a | bishop | fixed | 1.2300 | 1.2219 | -0.66 | 1.2198 | -0.83 | 1.41 | OK |
| V011b | bishop | fixed | 1.2200 | 1.2167 | -0.27 | 1.2167 | -0.27 | 1.41 | OK |
| V012 | bishop | fixed | 0.9800 | 0.9817 | +0.18 | 0.9818 | +0.18 | 1.51 | OK |
| V013a | bishop | search | 1.1400 | 1.1430 | +0.26 | 1.1429 | +0.25 | 2.44 | OK |
| V013a | bishop | search | 1.1300 | 1.1430 | +1.15 | 1.1429 | +1.14 | 2.44 | OK |
| V013b | bishop | search | 1.5400 | 1.5412 | +0.07 | 1.5408 | +0.05 | 2.32 | OK |
| V013c | bishop | search | 1.4300 | 1.4374 | +0.52 | 1.4371 | +0.49 | 2.35 | OK |
| V013d | bishop | search | 1.3300 | 1.3317 | +0.13 | 1.3314 | +0.11 | 2.38 | OK |
| V013e | bishop | search | 1.2500 | 1.2530 | +0.24 | 1.2528 | +0.22 | 2.40 | OK |
| V014 | janbu_corrected | fixed | 1.4600 | 1.4484 | -0.79 | 1.4482 | -0.81 | 1.34 | OK |
| V014 | janbu_corrected | fixed | 1.4480 | 1.4484 | +0.03 | 1.4482 | +0.02 | 1.03 | OK |
| V014 | spencer | fixed | 1.5760 | 1.5754 | -0.04 | 1.5755 | -0.03 | 1.03 | OK |
| V015 | janbu_corrected | fixed | 1.4790 | 1.4767 | -0.16 | 1.4764 | -0.18 | 1.03 | OK |
| V015 | janbu_simplified | fixed | 1.4460 | 1.4418 | -0.29 | 1.4418 | -0.29 | 1.03 | OK |
| V016a | bishop | fixed | 1.7870 | 1.7911 | +0.23 | 1.7905 | +0.19 | 1.03 | OK |
| V016a | spencer | fixed | 1.7910 | 1.7981 | +0.40 | 1.7975 | +0.36 | 1.03 | OK |
| V016a | bishop | fixed | 1.7900 | 1.7911 | +0.06 | 1.7905 | +0.03 | 1.28 | OK |
| V016b | bishop | fixed | 1.8350 | 1.8305 | -0.24 | 1.8302 | -0.26 | 1.03 | OK |
| V016b | spencer | fixed | 1.8390 | 1.8358 | -0.18 | 1.8354 | -0.20 | 1.03 | OK |
| V016b | bishop | fixed | 1.8300 | 1.8305 | +0.03 | 1.8302 | +0.01 | 1.27 | OK |
| V016c | bishop | fixed | 1.7900 | 1.7911 | +0.06 | 1.7904 | +0.02 | 1.28 | OK |
| V018 | spencer | fixed | 1.0510 | 1.0520 | +0.10 | 1.0520 | +0.10 | 1.05 | OK |
| V018 | morgenstern_price | fixed | 1.0090 | 1.0078 | -0.12 | 1.0078 | -0.12 | 1.05 | OK |
| V018 | morgenstern_price | fixed | 1.0170 | 1.0078 | -0.91 | 1.0078 | -0.91 | 1.05 | OK |
| V019 | spencer | search | 1.3800 | 1.3987 | +1.36 | 1.3985 | +1.34 | 2.36 | OK |
| V019 | spencer | search | 1.3830 | 1.3986 | +1.13 | 1.3985 | +1.12 | 2.04 | OK |
| V019 | spencer | search | 1.3980 | 1.3987 | +0.05 | 1.3985 | +0.04 | 2.04 | OK |
| V019 | bishop | search | 1.4010 | 1.4012 | +0.01 | 1.4009 | -0.00 | 2.04 | OK |
| V020 | spencer | search | 1.3360 | 1.3330 | -0.22 | 1.3329 | -0.23 | 2.04 | OK |
| V020 | spencer | search | 1.3300 | 1.3330 | +0.23 | 1.3329 | +0.22 | 2.38 | OK |
| V020 | spencer | search | 1.3380 | 1.3330 | -0.37 | 1.3329 | -0.38 | 2.04 | OK |
| V020 | bishop | search | 1.3420 | 1.3374 | -0.34 | 1.3373 | -0.35 | 2.04 | OK |
| V021a | morgenstern_price | fixed | 1.1320 | 1.1286 | -0.30 | 1.1283 | -0.33 | 2.04 | OK |
| V021a | bishop | fixed | 1.1178 | 1.1286 | +0.96 | 1.1283 | +0.94 | 2.00 | OK |
| V021a | bishop | fixed | 1.1280 | 1.1285 | +0.04 | 1.1283 | +0.03 | 2.04 | OK |
| V021b | morgenstern_price | fixed | 1.1160 | 1.1101 | -0.53 | 1.1098 | -0.56 | 2.04 | OK |
| V021b | bishop | fixed | 1.1088 | 1.1101 | +0.12 | 1.1098 | +0.09 | 2.00 | OK |
| V021b | bishop | fixed | 1.1090 | 1.1100 | +0.09 | 1.1098 | +0.07 | 2.05 | OK |
| V021c | morgenstern_price | fixed | 1.1100 | 1.1087 | -0.12 | 1.1084 | -0.15 | 2.45 | OK |
| V021c | bishop | fixed | 1.1096 | 1.1087 | -0.08 | 1.1084 | -0.11 | 2.00 | OK |
| V021c | bishop | fixed | 1.1080 | 1.1087 | +0.06 | 1.1084 | +0.04 | 2.05 | OK |
| V021d | morgenstern_price | fixed | 1.0630 | 1.0583 | -0.44 | 1.0580 | -0.47 | 2.05 | OK |
| V021d | bishop | fixed | 1.0639 | 1.0583 | -0.52 | 1.0580 | -0.55 | 2.00 | OK |
| V021d | bishop | fixed | 1.0580 | 1.0583 | +0.03 | 1.0580 | +0.00 | 2.05 | OK |
| V021e | morgenstern_price | fixed | 2.2480 | 2.2455 | -0.11 | 2.2449 | -0.14 | 2.02 | OK |
| V021e | bishop | fixed | 2.2343 | 2.2455 | +0.50 | 2.2449 | +0.48 | 2.00 | OK |
| V021e | bishop | fixed | 2.2450 | 2.2455 | +0.02 | 2.2449 | -0.00 | 2.02 | OK |
| V021f | morgenstern_price | fixed | 2.1380 | 2.1287 | -0.43 | 2.1281 | -0.46 | 2.02 | OK |
| V021f | bishop | fixed | 2.1396 | 2.1287 | -0.51 | 2.1281 | -0.54 | 2.00 | OK |
| V021f | bishop | fixed | 2.1280 | 2.1287 | +0.03 | 2.1281 | +0.00 | 2.02 | OK |
| V021g | morgenstern_price | fixed | 1.4220 | 1.4286 | +0.46 | 1.4281 | +0.43 | 2.04 | OK |
| V021g | bishop | fixed | 1.4239 | 1.4284 | +0.31 | 1.4279 | +0.28 | 2.00 | OK |
| V022a | morgenstern_price | fixed | 1.1580 | 1.1573 | -0.06 | 1.1571 | -0.07 | 1.04 | OK |
| V022a | bishop | fixed | 1.1625 | 1.1587 | -0.33 | 1.1586 | -0.34 | 1.00 | OK |
| V022a | bishop | fixed | 1.1600 | 1.1586 | -0.12 | 1.1586 | -0.12 | 1.43 | OK |
| V022b | morgenstern_price | fixed | 1.1780 | 1.1756 | -0.20 | 1.1746 | -0.29 | 1.04 | OK |
| V022b | bishop | fixed | 1.1850 | 1.1780 | -0.59 | 1.1773 | -0.65 | 1.04 | OK |
| V023 | spencer | fixed | 1.1450 | 1.1376 | -0.64 | 1.1381 | -0.60 | 1.04 | OK |
| V024 | bishop | fixed | 1.5630 | 1.5723 | +0.60 | 1.5717 | +0.56 | 1.03 | OK |
| V024 | spencer | fixed | 1.5570 | 1.5629 | +0.38 | 1.5622 | +0.33 | 1.03 | OK |
| V024 | bishop | fixed | 1.5700 | 1.5723 | +0.15 | 1.5717 | +0.11 | 1.32 | OK |
| V024 | bishop | fixed | 1.5720 | 1.5723 | +0.02 | 1.5717 | -0.02 | 1.03 | OK |
| V025 | bishop | search | 1.1420 | 1.1328 | -0.80 | 1.1323 | -0.85 | 2.04 | OK |
| V025 | spencer | search | 1.1420 | 1.1330 | -0.79 | 1.1325 | -0.83 | 2.04 | OK |
| V026-nc | spencer | search | 1.1900 | 1.1731 | -1.42 | 1.1702 | -1.67 | 2.42 | OK |
| V026 | bishop | search | 1.2280 | 1.2213 | -0.54 | 1.2198 | -0.67 | 2.04 | OK |
| V026 | bishop | search | 1.2200 | 1.2213 | +0.11 | 1.2198 | -0.02 | 2.41 | OK |
| V026 | spencer | search | 1.1900 | 1.1965 | +0.55 | 1.1949 | +0.41 | 2.42 | OK |
| V027 | spencer | search | 1.1240 | 1.1369 | +1.15 | 1.1344 | +0.93 | 2.04 | OK · cSlope no convergido |
| V028 | spencer | search | 1.1240 | 1.1250 | +0.09 | 1.1235 | -0.04 | 2.04 | OK |
| V029 | bishop | search | 1.1250 | 1.1201 | -0.44 | 1.1183 | -0.60 | 2.04 | OK |
| V029 | spencer | search | 1.1190 | 1.1201 | +0.10 | 1.1183 | -0.07 | 2.04 | OK |
| V030 | bishop | search | 1.4120 | 1.4129 | +0.06 | 1.4083 | -0.26 | 2.04 | OK |
| V030 | spencer | search | 1.4000 | 1.4028 | +0.20 | 1.3989 | -0.08 | 2.36 | OK |
| V031a | bishop | fixed | 2.5490 | 2.5339 | -0.59 | 2.5336 | -0.60 | 1.02 | OK |
| V031a | spencer | fixed | 2.5450 | 2.5309 | -0.55 | 2.5306 | -0.57 | 1.02 | OK |
| V031a | spencer | fixed | 2.5600 | 2.5309 | -1.14 | 2.5306 | -1.15 | 1.20 | OK |
| V031b | bishop | fixed | 1.3980 | 1.3895 | -0.61 | 1.3894 | -0.62 | 1.04 | OK |
| V031b | spencer | fixed | 1.3590 | 1.3521 | -0.51 | 1.3519 | -0.52 | 1.04 | OK |
| V031b | spencer | fixed | 1.3500 | 1.3521 | +0.15 | 1.3519 | +0.14 | 1.37 | OK |
| V032b | bishop | search | 1.1550 | 1.1547 | -0.03 | 1.1548 | -0.02 | 2.04 | OK |
| V032b | spencer | search | 1.1550 | 1.1547 | -0.03 | 1.1548 | -0.02 | 2.04 | OK |
| V032b | spencer | search | 1.1500 | 1.1547 | +0.41 | 1.1548 | +0.41 | 2.43 | OK |
| V033-nc | spencer | search | 1.5340 | 1.5236 | -0.67 | 1.5219 | -0.79 | 2.03 | OK |
| V033 | bishop | search | 1.5330 | 1.5217 | -0.74 | 1.5209 | -0.79 | 2.03 | OK |
| V033 | spencer | search | 1.5290 | 1.5336 | +0.30 | 1.5328 | +0.25 | 2.03 | OK |
| V034a-nc | spencer | search | 1.2620 | 1.2650 | +0.24 | 1.2649 | +0.23 | 2.04 | OK |
| V034a | bishop | search | 1.3130 | 1.3062 | -0.51 | 1.3060 | -0.53 | 2.04 | OK |
| V034a | spencer | search | 1.2760 | 1.2768 | +0.06 | 1.2762 | +0.01 | 2.04 | OK |
| V034b-nc | spencer | search | 1.1820 | 1.1705 | -0.97 | 1.1685 | -1.14 | 2.04 | OK |
| V034b | bishop | search | 1.3350 | 1.3304 | -0.35 | 1.3299 | -0.38 | 2.04 | OK |
| V034b | spencer | search | 1.3280 | 1.3286 | +0.04 | 1.3280 | +0.00 | 2.04 | OK |
| V035a | morgenstern_price | fixed | 1.5750 | 1.5687 | -0.40 | 1.5682 | -0.43 | 1.03 | OK |
| V036a-nc | spencer | search | 0.7400 | 0.7366 | -0.46 | 0.7360 | -0.54 | 2.68 | OK |
| V036a | bishop | search | 0.7610 | 0.7604 | -0.08 | 0.7568 | -0.56 | 2.07 | OK |
| V036a | spencer | search | 0.7560 | 0.7564 | +0.05 | 0.7521 | -0.52 | 2.07 | OK |
| V036a | spencer | search | 0.7500 | 0.7564 | +0.85 | 0.7521 | +0.28 | 2.67 | OK |
| V036b | bishop | search | 0.9090 | 0.9083 | -0.07 | 0.9059 | -0.35 | 2.06 | OK |
| V036b | spencer | search | 0.8980 | 0.9011 | +0.35 | 0.8982 | +0.02 | 2.06 | OK |
| V036b | spencer | search | 0.9000 | 0.9011 | +0.13 | 0.8982 | -0.20 | 2.56 | OK |
| V036c-nc | spencer | search | 1.0180 | 1.0156 | -0.24 | 1.0166 | -0.14 | 2.05 | OK |
| V036c | bishop | search | 1.0450 | 1.0424 | -0.25 | 1.0425 | -0.24 | 2.05 | OK |
| V036c | spencer | search | 1.0320 | 1.0287 | -0.32 | 1.0286 | -0.33 | 2.05 | OK |
| V036c | spencer | search | 1.0300 | 1.0287 | -0.13 | 1.0286 | -0.14 | 2.49 | OK |
| V036d-nc | spencer | search | 1.1160 | 1.1200 | +0.36 | 1.1173 | +0.11 | 2.04 | OK |
| V036d | bishop | search | 1.1540 | 1.1519 | -0.18 | 1.1521 | -0.17 | 2.04 | OK |
| V036d | spencer | search | 1.1340 | 1.1317 | -0.20 | 1.1315 | -0.22 | 2.04 | OK |
| V036d | spencer | search | 1.1300 | 1.1317 | +0.15 | 1.1315 | +0.14 | 2.44 | OK |
| V037 | bishop | search | 1.6290 | 1.6135 | -0.95 | 1.6134 | -0.96 | 2.03 | OK |
| V037 | spencer | search | 1.6200 | 1.6079 | -0.75 | 1.6073 | -0.78 | 2.31 | OK |
| V038 | bishop | search | 1.0900 | 1.0958 | +0.53 | 1.0693 | -1.90 | 2.46 | OK |
| V038 | spencer | search | 1.1000 | 1.0994 | -0.05 | 1.0771 | -2.09 | 2.45 | OK |
| V038 | bishop | search | 1.0700 | 1.0958 | +2.41 | 1.0693 | -0.06 | 2.47 | OK |
| V038b | spencer | search | 1.1600 | 1.1663 | +0.54 | 1.1578 | -0.19 | 2.43 | OK |
| V039 | spencer | search | 1.1670 | 1.1596 | -0.64 | 1.1618 | -0.45 | 2.04 | OK |
| V039 | spencer | search | 1.1600 | 1.1596 | -0.04 | 1.1618 | +0.15 | 2.43 | OK |
| V040 | bishop | search | 1.4610 | 1.4630 | +0.13 | 1.4593 | -0.12 | 3.03 | OK |
| V041a-nc | spencer | search | 1.5920 | 1.5901 | -0.12 | 1.5915 | -0.03 | 2.03 | OK |
| V041a | bishop | search | 1.6030 | 1.5977 | -0.33 | 1.5965 | -0.40 | 2.03 | OK |
| V041a | spencer | search | 1.5990 | 1.5958 | -0.20 | 1.5937 | -0.33 | 2.03 | OK |
| V041a | spencer | search | 1.6000 | 1.5958 | -0.27 | 1.5937 | -0.39 | 2.31 | OK |
| V041b-nc | spencer | search | 1.5900 | 1.5892 | -0.05 | 1.5898 | -0.01 | 2.31 | OK |
| V041b | bishop | search | 1.6030 | 1.5972 | -0.36 | 1.5964 | -0.41 | 2.03 | OK |
| V041b | spencer | search | 1.5990 | 1.5953 | -0.23 | 1.5931 | -0.37 | 2.03 | OK |
| V041b | spencer | search | 1.6000 | 1.5953 | -0.29 | 1.5931 | -0.43 | 2.31 | OK |
| V042 | bishop | fixed | 1.5840 | 1.5823 | -0.11 | 1.5820 | -0.13 | 1.03 | OK |
| V042 | spencer | fixed | 1.6480 | 1.6495 | +0.09 | 1.6492 | +0.07 | 1.03 | OK |
| V044 | bishop | fixed | 2.0800 | 2.0766 | -0.17 | 2.0760 | -0.19 | 1.24 | OK |
| V044 | morgenstern_price | fixed | 2.0760 | 2.0724 | -0.18 | 2.0717 | -0.21 | 1.02 | OK |
| V044 | spencer | fixed | 2.0730 | 2.0728 | -0.01 | 2.0721 | -0.04 | 1.02 | OK |
| V044b | bishop | fixed | 1.7660 | 1.7601 | -0.34 | 1.7595 | -0.37 | 1.03 | OK |
| V044b | morgenstern_price | fixed | 1.7640 | 1.7576 | -0.37 | 1.7569 | -0.40 | 1.03 | OK |
| V044b | spencer | fixed | 1.7610 | 1.7582 | -0.16 | 1.7576 | -0.19 | 1.03 | OK |
| V045 | bishop | fixed | 1.8340 | 1.8298 | -0.23 | 1.8290 | -0.27 | 1.03 | OK |
| V045 | morgenstern_price | fixed | 1.8320 | 1.8276 | -0.24 | 1.8267 | -0.29 | 1.03 | OK |
| V045 | spencer | fixed | 1.8300 | 1.8284 | -0.09 | 1.8275 | -0.14 | 1.27 | OK |
| V046a | spencer | fixed | 1.3820 | 1.3793 | -0.19 | 1.3794 | -0.19 | 1.04 | OK |
| V046a | morgenstern_price | fixed | 1.3700 | 1.3698 | -0.02 | 1.3699 | -0.01 | 1.36 | OK |
| V046a | spencer | fixed | 1.3730 | 1.3793 | +0.46 | 1.3794 | +0.47 | 1.04 | OK |
| V046b | spencer | fixed | 1.2450 | 1.2416 | -0.27 | 1.2417 | -0.27 | 1.04 | OK |
| V046b | morgenstern_price | fixed | 1.2450 | 1.2349 | -0.81 | 1.2349 | -0.81 | 1.04 | OK |
| V046c | spencer | fixed | 1.1240 | 1.1221 | -0.17 | 1.1222 | -0.16 | 1.04 | OK |
| V046c | morgenstern_price | fixed | 1.1180 | 1.1124 | -0.50 | 1.1125 | -0.49 | 1.04 | OK |
| V046c | spencer | fixed | 1.1180 | 1.1221 | +0.37 | 1.1222 | +0.38 | 1.04 | OK |
| V047a | bishop | search | 0.9870 | 0.9851 | -0.19 | 0.9851 | -0.19 | 2.05 | OK |
| V047a | spencer | search | 0.9860 | 0.9841 | -0.19 | 0.9841 | -0.19 | 2.05 | OK |
| V047a | janbu_corrected | search | 0.9900 | 0.9856 | -0.45 | 0.9855 | -0.46 | 2.51 | OK |
| V047a | morgenstern_price | search | 0.9910 | 0.9841 | -0.69 | 0.9841 | -0.70 | 2.05 | OK |
| V047a | bishop | search | 0.9920 | 0.9851 | -0.69 | 0.9851 | -0.70 | 2.05 | OK |
| V047a | spencer | search | 1.0000 | 0.9841 | -1.59 | 0.9841 | -1.59 | 2.50 | OK |
| V047b | bishop | search | 1.6640 | 1.6590 | -0.30 | 1.6591 | -0.30 | 2.03 | OK |
| V047b | morgenstern_price | search | 1.6600 | 1.6559 | -0.25 | 1.6560 | -0.24 | 2.30 | OK |
| V048 | bishop | search | 1.5960 | 1.5869 | -0.57 | 1.5869 | -0.57 | 2.03 | OK |
| V048 | spencer | search | 1.5920 | 1.5825 | -0.60 | 1.5824 | -0.60 | 2.03 | OK |
| V048 | janbu_corrected | search | 1.4890 | 1.4752 | -0.93 | 1.4748 | -0.95 | 2.03 | OK |
| V049 | bishop | search | 1.4050 | 1.4031 | -0.14 | 1.4029 | -0.15 | 2.04 | OK |
| V049 | spencer | search | 1.3750 | 1.3724 | -0.19 | 1.3721 | -0.21 | 2.04 | OK |
| V049 | janbu_corrected | search | 1.3570 | 1.3556 | -0.10 | 1.3550 | -0.15 | 2.04 | OK |
| V049 | morgenstern_price | search | 1.3820 | 1.3719 | -0.73 | 1.3716 | -0.75 | 2.04 | OK |
| V049 | bishop | search | 1.4030 | 1.4031 | +0.00 | 1.4029 | -0.01 | 2.04 | OK |
| V050a | janbu_corrected | fixed | 1.2940 | 1.2942 | +0.02 | 1.2939 | -0.01 | 1.04 | OK |
| V050a | spencer | fixed | 1.2770 | 1.2762 | -0.06 | 1.2762 | -0.06 | 1.04 | OK |
| V050a | morgenstern_price | fixed | 1.2610 | 1.2605 | -0.04 | 1.2605 | -0.04 | 1.04 | OK |
| V050b | spencer | search | 1.2460 | 1.2388 | -0.58 | 1.2254 | -1.66 | 2.04 | OK |
| V051 | spencer | search | 0.7070 | 0.7071 | +0.02 | 0.6953 | -1.66 | 2.07 | OK |
| V052a | bishop | search | 1.9480 | 1.9574 | +0.48 | 1.9483 | +0.01 | 2.03 | OK |
| V052a | spencer | search | 1.9480 | 1.9574 | +0.48 | 1.9483 | +0.01 | 2.03 | OK |
| V052a | janbu_corrected | search | 1.9490 | 1.9671 | +0.93 | 1.9520 | +0.16 | 2.03 | OK |
| V052a | bishop | search | 1.9510 | 1.9574 | +0.33 | 1.9483 | -0.14 | 2.03 | OK |
| V052b | bishop | fixed | 2.2080 | 2.2064 | -0.07 | 2.2064 | -0.07 | 1.02 | OK |
| V052b | spencer | fixed | 2.2920 | 2.2900 | -0.09 | 2.2901 | -0.08 | 1.02 | OK |
| V052b | janbu_corrected | fixed | 2.0730 | 2.0729 | -0.00 | 2.0728 | -0.01 | 1.02 | OK |
| V052b | morgenstern_price | fixed | 2.2990 | 2.2993 | +0.01 | 2.2994 | +0.02 | 1.02 | OK |
| V053 | spencer | search | 1.0100 | 1.0103 | +0.03 | 1.0061 | -0.39 | 3.50 | OK |
| V054 | bishop | search | 1.0870 | 1.0858 | -0.11 | 1.0855 | -0.14 | 2.05 | OK |
| V054 | spencer | search | 1.0930 | 1.0917 | -0.12 | 1.0913 | -0.15 | 2.05 | OK |
| V055 | spencer | search | 1.4000 | 1.3665 | -2.40 | 1.3662 | -2.42 | 5.00 | OK |
| V055 | spencer | search | 1.3660 | 1.3665 | +0.03 | 1.3662 | +0.01 | 2.04 | OK |
| V056 | janbu_corrected | fixed | 0.4850 | 0.4998 | +3.05 | 0.4995 | +2.98 | 3.10 | OK |
| V057a | spencer | search | 1.4600 | 1.4772 | +1.18 | 1.4721 | +0.83 | 3.34 | OK |
| V057a | spencer | search | 1.4680 | 1.4772 | +0.63 | 1.4721 | +0.28 | 2.03 | OK |
| V057b | spencer | search | 2.0400 | 2.0276 | -0.61 | 2.0229 | -0.84 | 3.25 | OK |
| V057b | spencer | search | 2.0220 | 2.0276 | +0.27 | 2.0229 | +0.05 | 2.02 | OK |
| V058 | spencer | search | 1.9000 | 1.9168 | +0.88 | 1.9152 | +0.80 | 5.00 | OK |
| V058 | spencer | search | 1.9150 | 1.9168 | +0.09 | 1.9152 | +0.01 | 2.03 | OK |
| V059a | spencer | search | 1.2150 | 1.2145 | -0.04 | 1.2136 | -0.11 | 2.04 | OK |
| V059b | spencer | search | 1.2900 | 1.2898 | -0.02 | 1.2892 | -0.06 | 2.39 | OK |
| V059c | spencer | search | 1.3150 | 1.3148 | -0.02 | 1.3118 | -0.24 | 2.04 | OK |
| V060a | bishop | search | 2.5290 | 2.5302 | +0.05 | 2.5303 | +0.05 | 2.02 | OK |
| V060b | bishop | fixed | 2.9730 | 2.9744 | +0.05 | 2.9743 | +0.04 | 1.02 | OK |
| V061 | morgenstern_price | fixed | 2.3600 | 2.3483 | -0.50 | 2.3483 | -0.49 | 1.21 | OK |
| V061 | morgenstern_price | fixed | 2.3430 | 2.3483 | +0.22 | 2.3483 | +0.23 | 1.02 | OK |
| V061 | spencer | fixed | 2.3830 | 2.3878 | +0.20 | 2.3879 | +0.21 | 1.02 | OK |
| V062a | bishop | fixed | 2.5600 | 2.5486 | -0.45 | 2.5485 | -0.45 | 1.20 | OK |
| V062a | bishop | fixed | 2.5510 | 2.5486 | -0.10 | 2.5485 | -0.10 | 1.02 | OK |
| V062b | bishop | fixed | 2.8060 | 2.8158 | +0.35 | 2.8155 | +0.34 | 1.02 | OK |
| V062b | bishop | fixed | 2.8200 | 2.8158 | -0.15 | 2.8155 | -0.16 | 1.18 | OK |
| V062c | bishop | fixed | 2.7710 | 2.7796 | +0.31 | 2.7792 | +0.29 | 1.02 | OK |
| V062c | bishop | fixed | 2.7770 | 2.7796 | +0.09 | 2.7792 | +0.08 | 1.02 | OK |
| V062d | bishop | fixed | 2.5890 | 2.5767 | -0.48 | 2.5769 | -0.47 | 1.02 | OK |
| V062d | bishop | fixed | 2.5830 | 2.5767 | -0.24 | 2.5769 | -0.24 | 1.02 | OK |
| V062e | bishop | fixed | 2.7030 | 2.6900 | -0.48 | 2.6902 | -0.47 | 1.02 | OK |
| V062e | bishop | fixed | 2.6920 | 2.6900 | -0.08 | 2.6902 | -0.07 | 1.02 | OK |
| V062f | bishop | fixed | 2.6730 | 2.6735 | +0.02 | 2.6732 | +0.01 | 1.02 | OK |
| V062f | bishop | fixed | 2.6720 | 2.6735 | +0.06 | 2.6732 | +0.04 | 1.02 | OK |
| V062g | bishop | fixed | 3.5860 | 3.5926 | +0.18 | 3.5918 | +0.16 | 1.01 | OK |
| V062g | bishop | fixed | 3.5980 | 3.5926 | -0.15 | 3.5918 | -0.17 | 1.01 | OK |
| V062h | bishop | fixed | 6.0690 | 6.0650 | -0.07 | 6.0630 | -0.10 | 1.01 | OK |
| V062h | bishop | fixed | 6.0740 | 6.0650 | -0.15 | 6.0630 | -0.18 | 1.01 | OK |
| V062i | bishop | fixed | 11.5830 | 11.5708 | -0.11 | 11.5667 | -0.14 | 1.00 | OK |
| V063 | spencer | search | 2.4550 | 2.4513 | -0.15 | 2.4511 | -0.16 | 2.02 | OK |
| V063 | bishop | search | 2.4300 | 2.4530 | +0.95 | 2.4528 | +0.94 | 2.21 | OK |
| V064 | bishop | fixed | 1.0200 | 1.0172 | -0.27 | 1.0172 | -0.28 | 1.49 | OK |
| V065 | spencer | fixed | 0.9640 | 0.9604 | -0.38 | 0.9585 | -0.57 | 1.05 | OK |
| V066a | bishop | fixed | 1.0400 | 1.0306 | -0.90 | 1.0306 | -0.90 | 1.48 | OK |
| V066b | spencer | fixed | 1.0110 | 1.0111 | +0.01 | 1.0111 | +0.01 | 1.05 | OK |
| V066c | bishop | fixed | 1.0000 | 1.0116 | +1.16 | 1.0116 | +1.16 | 1.50 | OK |
| V066e | bishop | fixed | 0.9580 | 0.9612 | +0.33 | 0.9612 | +0.33 | 1.05 | OK |
| V067 | bishop | search | 1.4390 | 1.4527 | +0.95 | 1.4359 | -0.22 | 2.03 | OK |
| V069a | bishop | search | 1.2000 | 1.2037 | +0.31 | 1.1998 | -0.02 | 3.42 | OK |
| V069a | spencer | search | 1.2000 | 1.2093 | +0.77 | 1.2049 | +0.41 | 3.42 | OK |
| V069b | bishop | fixed | 1.2120 | 1.2102 | -0.15 | 1.2095 | -0.21 | 1.04 | OK |
| V070 | bishop | search | 1.4170 | 1.4155 | -0.11 | 1.4147 | -0.17 | 2.04 | OK |
| V070 | bishop | search | 1.4100 | 1.4155 | +0.39 | 1.4147 | +0.33 | 3.35 | OK |
| V070 | spencer | search | 1.4220 | 1.4218 | -0.02 | 1.4210 | -0.07 | 2.04 | OK |
| V071a | bishop | fixed | 1.2930 | 1.2906 | -0.18 | 1.2896 | -0.26 | 1.04 | OK |
| V071a | spencer | fixed | 1.3000 | 1.2974 | -0.20 | 1.2964 | -0.28 | 1.38 | OK |
| V071b | bishop | search | 1.2930 | 1.2894 | -0.28 | 1.2883 | -0.36 | 2.04 | OK |
| V071b | spencer | search | 1.3000 | 1.2952 | -0.37 | 1.2944 | -0.43 | 2.38 | OK |
| V071b | janbu_simplified | search | 1.1510 | 1.1499 | -0.10 | 1.1478 | -0.28 | 2.04 | OK |
| V072a | bishop | fixed | 1.2850 | 1.2828 | -0.17 | 1.2821 | -0.23 | 1.04 | OK |
| V072a | spencer | fixed | 1.2900 | 1.2883 | -0.13 | 1.2875 | -0.19 | 1.39 | OK |
| V072b | bishop | search | 1.2850 | 1.2822 | -0.22 | 1.2815 | -0.27 | 2.04 | OK |
| V072b | spencer | search | 1.2900 | 1.2879 | -0.16 | 1.2871 | -0.22 | 2.39 | OK |
| V072b | janbu_simplified | search | 1.1410 | 1.1365 | -0.39 | 1.1352 | -0.51 | 2.04 | OK |
| V073 | bishop | search | 1.4170 | 1.4278 | +0.77 | 1.4099 | -0.50 | 2.04 | OK |
| V073 | spencer | search | 1.4220 | 1.4304 | +0.59 | 1.4146 | -0.52 | 2.04 | OK |
| V077 | spencer | fixed | 0.9400 | 0.9428 | +0.30 | 0.9428 | +0.30 | 1.53 | OK |
| V078 | morgenstern_price | fixed | 0.9600 | 0.9578 | -0.23 | 0.9578 | -0.23 | 1.52 | OK |
| V079 | janbu_simplified | fixed | 1.0490 | 1.0483 | -0.07 | 1.0483 | -0.07 | 1.05 | OK |
| V079 | spencer | fixed | 1.0490 | 1.0483 | -0.07 | 1.0483 | -0.07 | 1.05 | OK |
| V080 | morgenstern_price | fixed | 1.0490 | 1.0490 | +0.00 | 1.0490 | -0.00 | 1.05 | OK |
| V080 | spencer | fixed | 1.0490 | 1.0490 | +0.00 | 1.0490 | -0.00 | 1.05 | OK |
| V081a | bishop | fixed | 0.7640 | 0.7641 | +0.01 | 0.7641 | +0.01 | 1.07 | OK |
| V081b | bishop | fixed | 1.5040 | 1.5015 | -0.17 | 1.5012 | -0.19 | 1.03 | OK |
| V082a | bishop | fixed | 1.5320 | 1.5206 | -0.74 | 1.5204 | -0.76 | 2.03 | OK |
| V082a | spencer | fixed | 1.5320 | 1.5199 | -0.79 | 1.5196 | -0.81 | 2.03 | OK |
| V082a | morgenstern_price | fixed | 1.5320 | 1.5199 | -0.79 | 1.5196 | -0.81 | 2.03 | OK |
| V082a | janbu_corrected | fixed | 1.5440 | 1.5336 | -0.68 | 1.5333 | -0.69 | 2.03 | OK |
| V082b | bishop | fixed | 1.5110 | 1.4996 | -0.75 | 1.4994 | -0.77 | 2.03 | OK |
| V082b | spencer | fixed | 1.5100 | 1.4988 | -0.74 | 1.4985 | -0.76 | 2.33 | OK |
| V082b | morgenstern_price | fixed | 1.5100 | 1.4988 | -0.74 | 1.4986 | -0.76 | 2.33 | OK |
| V082b | janbu_corrected | fixed | 1.5200 | 1.5090 | -0.72 | 1.5088 | -0.74 | 2.33 | OK |
| V084a | janbu_corrected | fixed | 0.9890 | 0.9892 | +0.03 | 0.9884 | -0.07 | 1.05 | OK |
| V084b | janbu_corrected | fixed | 1.1230 | 1.1250 | +0.18 | 1.1243 | +0.11 | 1.04 | OK |
| V084c | janbu_corrected | fixed | 1.0430 | 1.0443 | +0.12 | 1.0435 | +0.05 | 1.05 | OK |
| V084d | janbu_corrected | fixed | 0.9450 | 0.9452 | +0.03 | 0.9443 | -0.08 | 1.05 | OK |
| V084e | janbu_corrected | fixed | 0.9220 | 0.9210 | -0.11 | 0.9199 | -0.22 | 1.05 | OK |
| V084f | janbu_corrected | fixed | 0.9230 | 0.9218 | -0.13 | 0.9206 | -0.26 | 1.05 | OK |
| V086b-auto | spencer | search | 0.9750 | 0.9672 | -0.80 | 0.9665 | -0.88 | 2.05 | OK |
| V086b | spencer | search | 0.9750 | 0.9690 | -0.61 | 0.9683 | -0.69 | 2.05 | OK |
| V086b | morgenstern_price | search | 0.9750 | 0.9690 | -0.61 | 0.9683 | -0.69 | 2.05 | OK |
| V086c | spencer | search | 1.2090 | 1.2100 | +0.08 | 1.2064 | -0.21 | 2.04 | OK |
| V086c | morgenstern_price | search | 1.2180 | 1.2185 | +0.04 | 1.2151 | -0.23 | 2.04 | OK |
| V086d | spencer | search | 0.9810 | 0.9740 | -0.71 | 0.9730 | -0.82 | 2.05 | OK |
| V086e | spencer | search | 1.2190 | 1.2067 | -1.01 | 1.2044 | -1.20 | 2.04 | OK |
| V087 | janbu_corrected | fixed | 2.2900 | 2.2487 | -1.80 | 2.2476 | -1.85 | 2.22 | OK |
| V088 | spencer | fixed | 2.4450 | 2.4419 | -0.13 | 2.4416 | -0.14 | 2.02 | OK |
| V088 | bishop | fixed | 2.4470 | 2.4426 | -0.18 | 2.4423 | -0.19 | 2.02 | OK |
| V088 | janbu_corrected | fixed | 2.4300 | 2.4443 | +0.59 | 2.4438 | +0.57 | 2.21 | OK |
| V088 | morgenstern_price | fixed | 2.4470 | 2.4419 | -0.21 | 2.4416 | -0.22 | 2.02 | OK |
| V089 | bishop | fixed | 2.7160 | 2.6992 | -0.62 | 2.6982 | -0.65 | 2.02 | OK |
| V089 | spencer | fixed | 2.7360 | 2.7218 | -0.52 | 2.7208 | -0.56 | 2.02 | OK |
| V089 | janbu_corrected | fixed | 2.6500 | 2.6486 | -0.05 | 2.6473 | -0.10 | 2.19 | OK |
| V089 | morgenstern_price | fixed | 2.7440 | 2.7280 | -0.58 | 2.7270 | -0.62 | 2.02 | OK |
| V090 | bishop | fixed | 1.3320 | 1.3207 | -0.85 | 1.3205 | -0.86 | 1.04 | OK |
| V090 | spencer | fixed | 1.3280 | 1.3169 | -0.84 | 1.3167 | -0.85 | 1.04 | OK |
| V090 | janbu_corrected | fixed | 1.3450 | 1.3408 | -0.31 | 1.3405 | -0.33 | 1.04 | OK |
| V090 | morgenstern_price | fixed | 1.3270 | 1.3166 | -0.79 | 1.3164 | -0.80 | 1.04 | OK |
| V091 | bishop | fixed | 1.2410 | 1.2374 | -0.29 | 1.2364 | -0.37 | 1.04 | OK |
| V091 | spencer | fixed | 1.2410 | 1.2374 | -0.29 | 1.2364 | -0.37 | 1.04 | OK |
| V091 | morgenstern_price | fixed | 1.2440 | 1.2374 | -0.53 | 1.2364 | -0.61 | 1.04 | OK |
| V091 | janbu_corrected | fixed | 1.3850 | 1.3896 | +0.33 | 1.3905 | +0.40 | 1.04 | OK |
| V092 | bishop | fixed | 2.0110 | 1.9914 | -0.97 | 1.9903 | -1.03 | 2.02 | OK |
| V092 | spencer | fixed | 2.0260 | 2.0057 | -1.00 | 2.0046 | -1.06 | 2.02 | OK |
| V092 | janbu_corrected | fixed | 1.8300 | 1.8247 | -0.29 | 1.8232 | -0.37 | 2.27 | OK |
| V092 | morgenstern_price | fixed | 2.0270 | 2.0058 | -1.04 | 2.0048 | -1.10 | 2.02 | OK |
| V093-nc | spencer | search | 1.3250 | 1.3253 | +0.02 | 1.3227 | -0.17 | 2.04 | OK |
| V093-nc | janbu_simplified | search | 1.1780 | 1.1776 | -0.03 | 1.1764 | -0.13 | 2.04 | OK |
| V093 | bishop | search | 1.3440 | 1.3431 | -0.07 | 1.3427 | -0.10 | 2.04 | OK |
| V094 | spencer | search | 1.3980 | 1.3997 | +0.12 | 1.4001 | +0.15 | 2.04 | OK |
| V094 | morgenstern_price | search | 1.3890 | 1.3913 | +0.17 | 1.3886 | -0.03 | 2.04 | OK |
| V095a | bishop | fixed | 1.1020 | 1.1010 | -0.09 | 1.1007 | -0.11 | 1.05 | OK |
| V095c | bishop | fixed | 1.1930 | 1.1956 | +0.22 | 1.1957 | +0.23 | 1.04 | OK |
| V096a | bishop | search | 1.8040 | 1.7977 | -0.35 | 1.7935 | -0.58 | 2.03 | OK |
| V096a | spencer | search | 1.8040 | 1.7993 | -0.26 | 1.7944 | -0.53 | 2.03 | OK |
| V096a | morgenstern_price | search | 1.7900 | 1.7842 | -0.32 | 1.7800 | -0.56 | 2.28 | OK |
| V096b | bishop | search | 1.1760 | 1.1751 | -0.07 | 1.1734 | -0.22 | 2.04 | OK |
| V096b | spencer | search | 1.1890 | 1.1902 | +0.10 | 1.1868 | -0.19 | 2.04 | OK |
| V096b | morgenstern_price | search | 1.1740 | 1.1745 | +0.04 | 1.1720 | -0.17 | 2.04 | OK |
| V096c | spencer | fixed | 1.8040 | 1.8000 | -0.22 | 1.7997 | -0.24 | 1.03 | OK |
| V096c | bishop | fixed | 1.8040 | 1.7996 | -0.25 | 1.7992 | -0.26 | 1.03 | OK |
| V096d | spencer | fixed | 1.8360 | 1.8252 | -0.59 | 1.8239 | -0.66 | 2.03 | OK |
| V096d | morgenstern_price | fixed | 1.8230 | 1.8097 | -0.73 | 1.8084 | -0.80 | 2.03 | OK |
| V096e | spencer | fixed | 1.2110 | 1.2137 | +0.23 | 1.2120 | +0.08 | 2.04 | OK |
| V096e | morgenstern_price | fixed | 1.1970 | 1.1987 | +0.15 | 1.1969 | -0.01 | 2.04 | OK |
| V097a | bishop | fixed | 1.1730 | 1.1725 | -0.05 | 1.1721 | -0.08 | 1.04 | OK |
| V098-nc | spencer | search | 1.3600 | 1.3571 | -0.22 | 1.3567 | -0.24 | 2.37 | OK |
| V098 | spencer | search | 1.3720 | 1.3724 | +0.03 | 1.3721 | +0.01 | 2.04 | OK |
| V100-nc | janbu_simplified | search | 1.5600 | 1.5589 | -0.07 | 1.5589 | -0.07 | 2.32 | OK |
| V100-nc | janbu_simplified | search | 1.5630 | 1.5589 | -0.26 | 1.5589 | -0.26 | 2.03 | OK |
| V100 | bishop | search | 1.6600 | 1.6678 | +0.47 | 1.6680 | +0.48 | 2.30 | OK |
| V101 | bishop | search | 1.3340 | 1.3339 | -0.01 | 1.3337 | -0.02 | 2.04 | OK |
| V101 | bishop | search | 1.3400 | 1.3339 | -0.45 | 1.3337 | -0.47 | 2.37 | OK |
| V101 | bishop | search | 1.3430 | 1.3339 | -0.68 | 1.3337 | -0.69 | 2.04 | OK |
| V102a-nc | spencer | search | 0.9990 | 0.9980 | -0.10 | 0.9978 | -0.12 | 2.05 | OK |
| V102a | spencer | search | 1.0000 | 1.0010 | +0.10 | 1.0011 | +0.11 | 2.50 | OK |
| V102a | spencer | search | 1.0010 | 1.0010 | -0.00 | 1.0011 | +0.01 | 2.05 | OK |
| V102a | spencer | search | 1.0010 | 1.0010 | -0.00 | 1.0011 | +0.01 | 2.05 | OK |
| V102a | bishop | search | 0.9910 | 0.9913 | +0.03 | 0.9912 | +0.02 | 2.05 | OK |
| V102a | bishop | search | 0.9930 | 0.9913 | -0.17 | 0.9912 | -0.18 | 2.05 | OK |
| V102b-nc | spencer | search | 0.9970 | 0.9966 | -0.04 | 0.9965 | -0.05 | 2.05 | OK |
| V102b | spencer | search | 1.0000 | 1.0007 | +0.07 | 1.0006 | +0.06 | 2.50 | OK |
| V102b | spencer | search | 1.0010 | 1.0007 | -0.03 | 1.0006 | -0.04 | 2.05 | OK |
| V102b | spencer | search | 1.0010 | 1.0007 | -0.03 | 1.0006 | -0.04 | 2.05 | OK |
| V102b | bishop | search | 0.9870 | 0.9865 | -0.06 | 0.9864 | -0.07 | 2.05 | OK |
| V102b | bishop | search | 0.9880 | 0.9865 | -0.16 | 0.9864 | -0.17 | 2.05 | OK |
| V103 | spencer | search | 1.0200 | 1.0081 | -1.17 | 1.0078 | -1.20 | 2.49 | OK |
| V103 | spencer | search | 1.0100 | 1.0081 | -0.19 | 1.0078 | -0.22 | 2.50 | OK |
| V104a | bishop | search | 2.3000 | 2.3058 | +0.25 | 2.2918 | -0.36 | 2.22 | OK |

Estado: veredicto de ogs (OK / FALLA / sin dato / no convergido). Si cSlope no reproduce el publicado, se añade «revisar conversión» (el fallo puede estar en el conversor, en el publicado o en el motor).

## Errores

- COMPOUND-D morgenstern_price/search cSlope: conversión no soportada: el material 'macizo': joints sobre hoek_brown no tiene conversión a cSlope (F8.13: solo una junta Mohr-Coulomb con escalón sobre una roca Mohr-Coulomb)
- ROCPLANE-R0 janbu_corrected/fixed cSlope: conversión no soportada: material 'roca', junta 1: la ventana con rampa (a=5 < b=10) no tiene conversión a cSlope (F8.13: solo el escalón, a = b)
- ROCPLANE-R0 janbu_simplified/fixed cSlope: conversión no soportada: material 'roca', junta 1: la ventana con rampa (a=5 < b=10) no tiene conversión a cSlope (F8.13: solo el escalón, a = b)
- ROCPLANE-R0 morgenstern_price/fixed cSlope: conversión no soportada: material 'roca', junta 1: la ventana con rampa (a=5 < b=10) no tiene conversión a cSlope (F8.13: solo el escalón, a = b)
- ROCPLANE-R0 spencer/fixed cSlope: conversión no soportada: material 'roca', junta 1: la ventana con rampa (a=5 < b=10) no tiene conversión a cSlope (F8.13: solo el escalón, a = b)
- ROCPLANE-R1 janbu_corrected/fixed cSlope: conversión no soportada: water.unit_weight=10.0 (kN/m3) con agua (piezometric_line o grieta con agua): cSlope 0.1.0 ignora waterUnitWeight y usa 9.807; el resultado no sería fiel
- ROCPLANE-R1 janbu_simplified/fixed cSlope: conversión no soportada: water.unit_weight=10.0 (kN/m3) con agua (piezometric_line o grieta con agua): cSlope 0.1.0 ignora waterUnitWeight y usa 9.807; el resultado no sería fiel
- ROCPLANE-R1 morgenstern_price/fixed cSlope: conversión no soportada: water.unit_weight=10.0 (kN/m3) con agua (piezometric_line o grieta con agua): cSlope 0.1.0 ignora waterUnitWeight y usa 9.807; el resultado no sería fiel
- ROCPLANE-R1 spencer/fixed cSlope: conversión no soportada: water.unit_weight=10.0 (kN/m3) con agua (piezometric_line o grieta con agua): cSlope 0.1.0 ignora waterUnitWeight y usa 9.807; el resultado no sería fiel
- ROCPLANE-R1-kh0 janbu_corrected/fixed cSlope: conversión no soportada: water.unit_weight=10.0 (kN/m3) con agua (piezometric_line o grieta con agua): cSlope 0.1.0 ignora waterUnitWeight y usa 9.807; el resultado no sería fiel
- ROCPLANE-R1-kh0 janbu_simplified/fixed cSlope: conversión no soportada: water.unit_weight=10.0 (kN/m3) con agua (piezometric_line o grieta con agua): cSlope 0.1.0 ignora waterUnitWeight y usa 9.807; el resultado no sería fiel
- ROCPLANE-R1-kh0 morgenstern_price/fixed cSlope: conversión no soportada: water.unit_weight=10.0 (kN/m3) con agua (piezometric_line o grieta con agua): cSlope 0.1.0 ignora waterUnitWeight y usa 9.807; el resultado no sería fiel
- ROCPLANE-R1-kh0 spencer/fixed cSlope: conversión no soportada: water.unit_weight=10.0 (kN/m3) con agua (piezometric_line o grieta con agua): cSlope 0.1.0 ignora waterUnitWeight y usa 9.807; el resultado no sería fiel
- ROCPLANE-R1-roca janbu_corrected/fixed cSlope: conversión no soportada: water.unit_weight=10.0 (kN/m3) con agua (piezometric_line o grieta con agua): cSlope 0.1.0 ignora waterUnitWeight y usa 9.807; el resultado no sería fiel
- ROCPLANE-R1-roca janbu_simplified/fixed cSlope: conversión no soportada: water.unit_weight=10.0 (kN/m3) con agua (piezometric_line o grieta con agua): cSlope 0.1.0 ignora waterUnitWeight y usa 9.807; el resultado no sería fiel
- ROCPLANE-R1-roca morgenstern_price/fixed cSlope: conversión no soportada: water.unit_weight=10.0 (kN/m3) con agua (piezometric_line o grieta con agua): cSlope 0.1.0 ignora waterUnitWeight y usa 9.807; el resultado no sería fiel
- ROCPLANE-R1-roca spencer/fixed cSlope: conversión no soportada: water.unit_weight=10.0 (kN/m3) con agua (piezometric_line o grieta con agua): cSlope 0.1.0 ignora waterUnitWeight y usa 9.807; el resultado no sería fiel

## Comparación por cruce de las fuerzas de los refuerzos

Las fuerzas que ogs aplica (`reinforcement_forces`, estado `applied`) frente a las del oráculo (`reinforcementForces`), emparejadas por elemento y por orden de `x`. En una búsqueda cada motor halla su círculo: ogs se vuelve a correr sobre el círculo crítico del oráculo (marca «◇»). `fx`, `fy` en coordenadas del modelo; la dirección es el ángulo del vector de la fuerza sobre la masa.

| caso | método | cruces ogs | cruces oráculo | emparejados | máx \|Δx,y\| | máx \|ΔF\| | sin explicar |
|---|---|---:|---:|---:|---:|---:|---:|
| V010 | morgenstern_price | 1 | 1 | 1 | 4.0e-04 | 0.0e+00 | 0 |
| V010 | bishop | 1 | 1 | 1 | 4.0e-04 | 0.0e+00 | 0 |
| V010b | bishop | 1 | 1 | 1 | 9.2e-04 | 0.0e+00 | 0 |
| V011a | bishop | 1 | 1 | 1 | 2.5e-03 | 0.0e+00 | 0 |
| V011b | bishop | 1 | 1 | 1 | 8.6e-05 | 0.0e+00 | 0 |
| V012 | bishop | 1 | 1 | 1 | 2.2e-03 | 0.0e+00 | 0 |
| V013b ◇ | bishop | 0 | 1 | 0 | 0.0e+00 | 0.0e+00 | 1 |
| V013c ◇ | bishop | 1 | 1 | 1 | 1.2e-03 | 7.7e-02 | 1 |
| V013d ◇ | bishop | 1 | 1 | 1 | 1.4e-03 | 5.7e-02 | 1 |
| V013e ◇ | bishop | 1 | 1 | 1 | 1.8e-07 | 4.3e-06 | 1 |
| V014 | janbu_corrected | 8 | 8 | 8 | 1.8e-15 | 8.9e-14 | 0 |
| V014 | janbu_corrected | 8 | 8 | 8 | 1.8e-15 | 8.9e-14 | 0 |
| V014 | spencer | 8 | 8 | 8 | 1.8e-15 | 8.9e-14 | 0 |
| V015 | janbu_corrected | 3 | 3 | 3 | 9.3e-15 | 5.9e-14 | 0 |
| V015 | janbu_simplified | 3 | 3 | 3 | 9.3e-15 | 5.9e-14 | 0 |
| V016b | bishop | 0 | 0 | 0 | 0.0e+00 | 0.0e+00 | 0 |
| V016b | spencer | 0 | 0 | 0 | 0.0e+00 | 0.0e+00 | 0 |
| V016b | bishop | 0 | 0 | 0 | 0.0e+00 | 0.0e+00 | 0 |
| V035a | morgenstern_price | 1 | 1 | 1 | 4.7e-04 | 0.0e+00 | 0 |
| V037 ◇ | bishop | 5 | 5 | 5 | 1.2e-03 | 0.0e+00 | 0 |
| V037 ◇ | spencer | 5 | 5 | 5 | 1.2e-03 | 0.0e+00 | 0 |
| V064 | bishop | 15 | 15 | 15 | 8.9e-04 | 2.2e-03 | 0 |
| V065 | spencer | 2 | 2 | 2 | 3.3e-03 | 0.0e+00 | 0 |
| V066a | bishop | 15 | 15 | 15 | 8.6e-04 | 0.0e+00 | 0 |
| V066b | spencer | 9 | 9 | 9 | 2.7e-04 | 1.2e-03 | 0 |
| V066c | bishop | 15 | 15 | 15 | 4.4e-04 | 0.0e+00 | 0 |
| V066e | bishop | 15 | 15 | 15 | 4.1e-04 | 0.0e+00 | 0 |
| V084a | janbu_corrected | 7 | 7 | 7 | 1.8e-15 | 1.3e-14 | 0 |
| V084b | janbu_corrected | 7 | 7 | 7 | 1.8e-15 | 1.8e-15 | 0 |
| V084c | janbu_corrected | 7 | 7 | 7 | 1.8e-15 | 6.3e-15 | 0 |
| V084d | janbu_corrected | 7 | 7 | 7 | 0.0e+00 | 1.8e-15 | 0 |
| V084e | janbu_corrected | 7 | 7 | 7 | 2.2e-16 | 1.8e-15 | 0 |
| V084f | janbu_corrected | 7 | 7 | 7 | 0.0e+00 | 1.8e-15 | 0 |
| V095c | bishop | 1 | 1 | 1 | 8.8e-04 | 1.7e-01 | 0 |

**34** checks, **164** cruces emparejados, **4** diferencias sin explicar.

Ni ogs ni el oráculo aplican fuerza en: V016b (bishop), V016b (spencer). La superficie no cruza ningún elemento, así que el FS es el del talud sin refuerzo y el acuerdo con lo publicado no prueba nada sobre los refuerzos.

### Diferencias por cruce

| caso | método | elemento | x ogs | x oráculo | Δx | fuerza ogs | fuerza oráculo | ΔF | dirección ogs → oráculo (°) | explicación |
|---|---|---|---:|---:|---:|---:|---:|---:|---|---|
| V013c | bishop | P1 | 17.50000 | 17.50000 | +0.0e+00 | (118.0200; 0.0000) | (117.9432; 0.0000) | 7.7e-02 | +0.00 → +0.00 | SIN EXPLICAR |
| V013d | bishop | P1 | 17.50000 | 17.50000 | +0.0e+00 | (80.3430; 0.0000) | (80.2864; 0.0000) | 5.7e-02 | +0.00 → +0.00 | SIN EXPLICAR |
| V013e | bishop | P1 | 17.50000 | 17.50000 | +0.0e+00 | (49.0039; 0.0000) | (49.0039; 0.0000) | 4.3e-06 | +0.00 → +0.00 | SIN EXPLICAR |
| V064 | bishop | R1 | 6.30037 | 6.30037 | -4.0e-06 | (7.2955; 0.0000) | (7.2954; 0.0000) | 1.2e-04 | +0.00 → +0.00 | rampa `development`: ΔF = (Tmax/ℓ)·Δs, con Δs la diferencia de posición del cruce (el oráculo cruza con la poligonal de sus dovelas, ogs con el arco) |
| V064 | bishop | R3 | 7.60257 | 7.60219 | -3.8e-04 | (9.0480; 0.0000) | (9.0458; 0.0000) | 2.2e-03 | +0.00 → +0.00 | rampa `development`: ΔF = (Tmax/ℓ)·Δs, con Δs la diferencia de posición del cruce (el oráculo cruza con la poligonal de sus dovelas, ogs con el arco) |
| V066b | spencer | R11 | 12.89523 | 12.89520 | -2.3e-05 | (0.2504; 0.0000) | (0.2516; 0.0000) | 1.2e-03 | +0.00 → +0.00 | rampa `development`: ΔF = (Tmax/ℓ)·Δs, con Δs la diferencia de posición del cruce (el oráculo cruza con la poligonal de sus dovelas, ogs con el arco) |
| V095c | bishop | P1 | 9.00000 | 9.00000 | +0.0e+00 | (6.6852; 8.3545) | (6.8170; 8.2473) | 1.7e-01 | +51.33 → +50.42 | misma magnitud, otra dirección: el oráculo mide la base en la cuerda de su dovela, ogs en la tangente exacta del círculo en el cruce |
| V013b | bishop | P1 | | | | solo oráculo: (0.0000; 0.0000) en x = 17.50000 | | | | SIN EXPLICAR |

### Cruces

Todos los cruces emparejados (los checks con el mismo círculo y las mismas fuerzas se listan una vez). `Δr` es la distancia del punto del oráculo al círculo exacto: el oráculo cruza con la poligonal de sus dovelas, que queda por dentro del arco.

| caso | elemento | x | y | fx ogs | fy ogs | dir ogs (°) | fx oráculo | fy oráculo | dir oráculo (°) | Δx | Δr oráculo |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| V010 | R1 | 15.89536 | 1.00000 | 200.0000 | 0.0000 | +0.00 | 200.0000 | 0.0000 | +0.00 | -4.0e-04 | -3.7e-04 |
| V010b | R1 | 16.25864 | 0.90000 | 200.0000 | 0.0000 | +0.00 | 200.0000 | 0.0000 | +0.00 | -9.2e-04 | -8.1e-04 |
| V011a | R1 | -25.44313 | 0.90000 | -200.0000 | -0.0000 | -180.00 | -200.0000 | -0.0000 | -180.00 | +2.5e-03 | -2.3e-03 |
| V011b | R1 | -31.93451 | 0.90000 | -200.0000 | -0.0000 | -180.00 | -200.0000 | -0.0000 | -180.00 | +8.6e-05 | -7.7e-05 |
| V012 | R1 | -30.44820 | 0.90000 | -200.0000 | -0.0000 | -180.00 | -200.0000 | -0.0000 | -180.00 | +2.2e-03 | -2.0e-03 |
| V013c | P1 | 17.50000 | 1.85569 | 118.0200 | 0.0000 | +0.00 | 117.9432 | 0.0000 | +0.00 | +0.0e+00 | -1.1e-03 |
| V013d | P1 | 17.50000 | 1.64870 | 80.3430 | 0.0000 | +0.00 | 80.2864 | 0.0000 | +0.00 | +0.0e+00 | -1.3e-03 |
| V013e | P1 | 17.50000 | 1.48111 | 49.0039 | 0.0000 | +0.00 | 49.0039 | 0.0000 | +0.00 | +0.0e+00 | -1.7e-07 |
| V014 | R2 | 11.19085 | 6.52272 | 0.7679 | 0.5522 | +35.72 | 0.7679 | 0.5522 | +35.72 | +0.0e+00 | — |
| V014 | R4 | 9.66482 | 5.42544 | 7.2001 | 5.1772 | +35.72 | 7.2001 | 5.1772 | +35.72 | -1.8e-15 | — |
| V014 | R6 | 8.13880 | 4.32816 | 13.0692 | 9.3974 | +35.72 | 13.0692 | 9.3974 | +35.72 | +0.0e+00 | — |
| V014 | R8 | 6.61277 | 3.23088 | 13.0692 | 9.3974 | +35.72 | 13.0692 | 9.3974 | +35.72 | +8.9e-16 | — |
| V014 | R10 | 5.08675 | 2.13360 | 13.0692 | 9.3974 | +35.72 | 13.0692 | 9.3974 | +35.72 | +8.9e-16 | — |
| V014 | R12 | 3.56072 | 1.03632 | 26.2096 | 18.8459 | +35.72 | 26.2096 | 18.8459 | +35.72 | -8.9e-16 | — |
| V014 | R13 | 2.79771 | 0.48768 | 26.2096 | 18.8459 | +35.72 | 26.2096 | 18.8459 | +35.72 | +4.4e-16 | — |
| V014 | R14 | 2.11948 | 0.00000 | 26.2096 | 18.8459 | +35.72 | 26.2096 | 18.8459 | +35.72 | +0.0e+00 | — |
| V015 | R1 | 4.43534 | 4.02777 | 198.9687 | -92.7806 | -25.00 | 198.9687 | -92.7806 | -25.00 | +3.6e-15 | — |
| V015 | R2 | 1.77414 | 1.61111 | 271.5039 | -126.6042 | -25.00 | 271.5039 | -126.6042 | -25.00 | +9.3e-15 | — |
| V015 | P1 | 0.15240 | 0.13840 | 86.1040 | 0.0000 | +0.00 | 86.1040 | 0.0000 | +0.00 | +7.2e-15 | — |
| V035a | R1 | 11.17963 | 6.09600 | 131.3451 | 0.0000 | +0.00 | 131.3451 | 0.0000 | +0.00 | -4.7e-04 | -3.6e-04 |
| V037 | R1 | 4.46953 | 1.21920 | 11.6751 | 0.0000 | +0.00 | 11.6751 | 0.0000 | +0.00 | -1.2e-03 | -5.3e-04 |
| V037 | R2 | 6.47726 | 2.43840 | 11.6751 | 0.0000 | +0.00 | 11.6751 | 0.0000 | +0.00 | -6.2e-04 | -3.7e-04 |
| V037 | R3 | 7.88497 | 3.65760 | 11.6751 | 0.0000 | +0.00 | 11.6751 | 0.0000 | +0.00 | -2.7e-04 | -1.9e-04 |
| V037 | R4 | 8.95037 | 4.87680 | 11.6751 | 0.0000 | +0.00 | 11.6751 | 0.0000 | +0.00 | -3.8e-04 | -3.0e-04 |
| V037 | R5 | 9.77541 | 6.09600 | 11.6751 | 0.0000 | +0.00 | 11.6751 | 0.0000 | +0.00 | -9.9e-05 | -8.5e-05 |
| V037 | R1 | 4.49302 | 1.21920 | 11.6751 | 0.0000 | +0.00 | 11.6751 | 0.0000 | +0.00 | -1.2e-03 | -5.1e-04 |
| V037 | R2 | 6.48743 | 2.43840 | 11.6751 | 0.0000 | +0.00 | 11.6751 | 0.0000 | +0.00 | -7.7e-04 | -4.6e-04 |
| V037 | R3 | 7.88269 | 3.65760 | 11.6751 | 0.0000 | +0.00 | 11.6751 | 0.0000 | +0.00 | -3.2e-04 | -2.3e-04 |
| V037 | R4 | 8.93615 | 4.87680 | 11.6751 | 0.0000 | +0.00 | 11.6751 | 0.0000 | +0.00 | -8.1e-07 | -6.4e-07 |
| V037 | R5 | 9.74938 | 6.09600 | 11.6751 | 0.0000 | +0.00 | 11.6751 | 0.0000 | +0.00 | -3.5e-04 | -3.0e-04 |
| V064 | R1 | 6.30037 | 6.30000 | 7.2955 | 0.0000 | +0.00 | 7.2954 | 0.0000 | +0.00 | -4.0e-06 | -2.6e-06 |
| V064 | R2 | 6.98282 | 6.90000 | 10.1000 | 0.0000 | +0.00 | 10.1000 | 0.0000 | +0.00 | -4.1e-04 | -2.8e-04 |
| V064 | R3 | 7.60257 | 7.50000 | 9.0480 | 0.0000 | +0.00 | 9.0458 | 0.0000 | +0.00 | -3.8e-04 | -2.7e-04 |
| V064 | R4 | 8.16813 | 8.10000 | 10.1000 | 0.0000 | +0.00 | 10.1000 | 0.0000 | +0.00 | -4.5e-04 | -3.4e-04 |
| V064 | R5 | 8.68597 | 8.70000 | 10.1000 | 0.0000 | +0.00 | 10.1000 | 0.0000 | +0.00 | -1.6e-04 | -1.3e-04 |
| V064 | R6 | 9.16114 | 9.30000 | 10.1000 | 0.0000 | +0.00 | 10.1000 | 0.0000 | +0.00 | -2.1e-04 | -1.7e-04 |
| V064 | R7 | 9.59766 | 9.90000 | 10.1000 | 0.0000 | +0.00 | 10.1000 | 0.0000 | +0.00 | -3.6e-04 | -3.0e-04 |
| V064 | R8 | 9.99877 | 10.50000 | 10.1000 | 0.0000 | +0.00 | 10.1000 | 0.0000 | +0.00 | -3.2e-04 | -2.7e-04 |
| V064 | R9 | 10.36717 | 11.10000 | 10.1000 | 0.0000 | +0.00 | 10.1000 | 0.0000 | +0.00 | -3.1e-04 | -2.7e-04 |
| V064 | R10 | 10.70507 | 11.70000 | 10.1000 | 0.0000 | +0.00 | 10.1000 | 0.0000 | +0.00 | -4.9e-04 | -4.3e-04 |
| V064 | R11 | 11.01436 | 12.30000 | 10.1000 | 0.0000 | +0.00 | 10.1000 | 0.0000 | +0.00 | -2.4e-04 | -2.2e-04 |
| V064 | R12 | 11.29659 | 12.90000 | 10.1000 | 0.0000 | +0.00 | 10.1000 | 0.0000 | +0.00 | -6.4e-04 | -5.9e-04 |
| V064 | R13 | 11.55312 | 13.50000 | 10.1000 | 0.0000 | +0.00 | 10.1000 | 0.0000 | +0.00 | -7.4e-04 | -6.8e-04 |
| V064 | R14 | 11.78508 | 14.10000 | 10.1000 | 0.0000 | +0.00 | 10.1000 | 0.0000 | +0.00 | -8.9e-04 | -8.4e-04 |
| V064 | R15 | 11.99346 | 14.70000 | 10.1000 | 0.0000 | +0.00 | 10.1000 | 0.0000 | +0.00 | -7.3e-04 | -6.9e-04 |
| V065 | R1 | 11.28087 | 6.30000 | 10.0000 | 0.0000 | +0.00 | 10.0000 | 0.0000 | +0.00 | -2.4e-03 | -1.4e-03 |
| V065 | R2 | 12.00255 | 6.90000 | 10.0000 | 0.0000 | +0.00 | 10.0000 | 0.0000 | +0.00 | -3.3e-03 | -2.2e-03 |
| V066a | R1 | 6.29857 | 6.30000 | 10.0000 | 0.0000 | +0.00 | 10.0000 | 0.0000 | +0.00 | -1.5e-05 | -9.9e-06 |
| V066a | R2 | 6.97070 | 6.90000 | 10.0000 | 0.0000 | +0.00 | 10.0000 | 0.0000 | +0.00 | -2.1e-04 | -1.4e-04 |
| V066a | R3 | 7.58191 | 7.50000 | 10.0000 | 0.0000 | +0.00 | 10.0000 | 0.0000 | +0.00 | -3.0e-04 | -2.1e-04 |
| V066a | R4 | 8.14027 | 8.10000 | 10.0000 | 0.0000 | +0.00 | 10.0000 | 0.0000 | +0.00 | -2.7e-05 | -2.0e-05 |
| V066a | R5 | 8.65194 | 8.70000 | 10.0000 | 0.0000 | +0.00 | 10.0000 | 0.0000 | +0.00 | -4.3e-04 | -3.3e-04 |
| V066a | R6 | 9.12175 | 9.30000 | 10.0000 | 0.0000 | +0.00 | 10.0000 | 0.0000 | +0.00 | -3.2e-04 | -2.6e-04 |
| V066a | R7 | 9.55357 | 9.90000 | 10.0000 | 0.0000 | +0.00 | 10.0000 | 0.0000 | +0.00 | -2.3e-04 | -1.9e-04 |
| V066a | R8 | 9.95054 | 10.50000 | 10.0000 | 0.0000 | +0.00 | 10.0000 | 0.0000 | +0.00 | -3.9e-04 | -3.3e-04 |
| V066a | R9 | 10.31526 | 11.10000 | 10.0000 | 0.0000 | +0.00 | 10.0000 | 0.0000 | +0.00 | -4.1e-04 | -3.5e-04 |
| V066a | R10 | 10.64987 | 11.70000 | 10.0000 | 0.0000 | +0.00 | 10.0000 | 0.0000 | +0.00 | -4.8e-04 | -4.2e-04 |
| V066a | R11 | 10.95619 | 12.30000 | 10.0000 | 0.0000 | +0.00 | 10.0000 | 0.0000 | +0.00 | -5.2e-05 | -4.7e-05 |
| V066a | R12 | 11.23575 | 12.90000 | 10.0000 | 0.0000 | +0.00 | 10.0000 | 0.0000 | +0.00 | -6.0e-04 | -5.4e-04 |
| V066a | R13 | 11.48987 | 13.50000 | 10.0000 | 0.0000 | +0.00 | 10.0000 | 0.0000 | +0.00 | -7.3e-04 | -6.8e-04 |
| V066a | R14 | 11.71964 | 14.10000 | 10.0000 | 0.0000 | +0.00 | 10.0000 | 0.0000 | +0.00 | -8.6e-04 | -8.1e-04 |
| V066a | R15 | 11.92603 | 14.70000 | 10.0000 | 0.0000 | +0.00 | 10.0000 | 0.0000 | +0.00 | -6.8e-04 | -6.5e-04 |
| V066b | R1 | 6.29519 | 6.30000 | 11.4000 | 0.0000 | +0.00 | 11.4000 | 0.0000 | +0.00 | -2.2e-05 | -1.3e-05 |
| V066b | R2 | 7.10097 | 6.90000 | 11.4000 | 0.0000 | +0.00 | 11.4000 | 0.0000 | +0.00 | -2.6e-04 | -1.6e-04 |
| V066b | R3 | 7.86705 | 7.50000 | 11.4000 | 0.0000 | +0.00 | 11.4000 | 0.0000 | +0.00 | -3.9e-05 | -2.5e-05 |
| V066b | R4 | 8.59691 | 8.10000 | 11.4000 | 0.0000 | +0.00 | 11.4000 | 0.0000 | +0.00 | -1.6e-04 | -1.0e-04 |
| V066b | R5 | 9.29351 | 8.70000 | 11.4000 | 0.0000 | +0.00 | 11.4000 | 0.0000 | +0.00 | -2.1e-04 | -1.4e-04 |
| V066b | R6 | 9.95938 | 9.30000 | 11.4000 | 0.0000 | +0.00 | 11.4000 | 0.0000 | +0.00 | -9.1e-05 | -6.2e-05 |
| V066b | R7 | 10.59671 | 9.90000 | 11.4000 | 0.0000 | +0.00 | 11.4000 | 0.0000 | +0.00 | -2.7e-04 | -1.9e-04 |
| V066b | R8 | 11.20739 | 10.50000 | 11.4000 | 0.0000 | +0.00 | 11.4000 | 0.0000 | +0.00 | -2.1e-04 | -1.5e-04 |
| V066b | R11 | 12.89523 | 12.30000 | 0.2504 | 0.0000 | +0.00 | 0.2516 | 0.0000 | +0.00 | -2.3e-05 | -1.8e-05 |
| V066c | R1 | 6.30011 | 6.30000 | 11.0000 | 0.0000 | +0.00 | 11.0000 | 0.0000 | +0.00 | -8.8e-07 | -5.9e-07 |
| V066c | R2 | 6.93051 | 6.90000 | 11.0000 | 0.0000 | +0.00 | 11.0000 | 0.0000 | +0.00 | -8.9e-05 | -6.2e-05 |
| V066c | R3 | 7.51531 | 7.50000 | 11.0000 | 0.0000 | +0.00 | 11.0000 | 0.0000 | +0.00 | -1.1e-04 | -8.1e-05 |
| V066c | R4 | 8.05917 | 8.10000 | 11.0000 | 0.0000 | +0.00 | 11.0000 | 0.0000 | +0.00 | -2.5e-04 | -1.9e-04 |
| V066c | R5 | 8.56588 | 8.70000 | 11.0000 | 0.0000 | +0.00 | 11.0000 | 0.0000 | +0.00 | -1.5e-04 | -1.2e-04 |
| V066c | R6 | 9.03856 | 9.30000 | 11.0000 | 0.0000 | +0.00 | 11.0000 | 0.0000 | +0.00 | -2.4e-04 | -1.9e-04 |
| V066c | R7 | 9.47981 | 9.90000 | 11.0000 | 0.0000 | +0.00 | 11.0000 | 0.0000 | +0.00 | -2.3e-04 | -1.8e-04 |
| V066c | R8 | 9.89184 | 10.50000 | 7.5000 | 0.0000 | +0.00 | 7.5000 | 0.0000 | +0.00 | -3.4e-04 | -2.8e-04 |
| V066c | R9 | 10.27649 | 11.10000 | 7.5000 | 0.0000 | +0.00 | 7.5000 | 0.0000 | +0.00 | -3.5e-04 | -3.0e-04 |
| V066c | R10 | 10.63539 | 11.70000 | 7.5000 | 0.0000 | +0.00 | 7.5000 | 0.0000 | +0.00 | -4.0e-04 | -3.4e-04 |
| V066c | R11 | 10.96990 | 12.30000 | 7.5000 | 0.0000 | +0.00 | 7.5000 | 0.0000 | +0.00 | -2.2e-04 | -1.9e-04 |
| V066c | R12 | 11.28125 | 12.90000 | 7.5000 | 0.0000 | +0.00 | 7.5000 | 0.0000 | +0.00 | -4.4e-04 | -4.0e-04 |
| V066c | R13 | 11.57046 | 13.50000 | 7.5000 | 0.0000 | +0.00 | 7.5000 | 0.0000 | +0.00 | -1.1e-04 | -9.5e-05 |
| V066c | R14 | 11.83846 | 14.10000 | 7.5000 | 0.0000 | +0.00 | 7.5000 | 0.0000 | +0.00 | -2.0e-04 | -1.8e-04 |
| V066c | R15 | 12.08607 | 14.70000 | 7.5000 | 0.0000 | +0.00 | 7.5000 | 0.0000 | +0.00 | -1.8e-04 | -1.7e-04 |
| V066e | R1 | 6.29414 | 6.30000 | 10.0000 | 0.0000 | +0.00 | 10.0000 | 0.0000 | +0.00 | -5.1e-05 | -3.4e-05 |
| V066e | R2 | 6.93542 | 6.90000 | 10.0000 | 0.0000 | +0.00 | 10.0000 | 0.0000 | +0.00 | -5.6e-05 | -3.9e-05 |
| V066e | R3 | 7.52961 | 7.50000 | 10.0000 | 0.0000 | +0.00 | 10.0000 | 0.0000 | +0.00 | -1.9e-04 | -1.4e-04 |
| V066e | R4 | 8.08167 | 8.10000 | 10.0000 | 0.0000 | +0.00 | 10.0000 | 0.0000 | +0.00 | -2.8e-04 | -2.1e-04 |
| V066e | R5 | 8.59562 | 8.70000 | 10.0000 | 0.0000 | +0.00 | 10.0000 | 0.0000 | +0.00 | -3.4e-04 | -2.6e-04 |
| V066e | R6 | 9.07473 | 9.30000 | 10.0000 | 0.0000 | +0.00 | 10.0000 | 0.0000 | +0.00 | -7.5e-05 | -5.9e-05 |
| V066e | R7 | 9.52174 | 9.90000 | 10.0000 | 0.0000 | +0.00 | 10.0000 | 0.0000 | +0.00 | -3.2e-04 | -2.6e-04 |
| V066e | R8 | 9.93893 | 10.50000 | 10.0000 | 0.0000 | +0.00 | 10.0000 | 0.0000 | +0.00 | -2.9e-04 | -2.4e-04 |
| V066e | R9 | 10.32827 | 11.10000 | 10.0000 | 0.0000 | +0.00 | 10.0000 | 0.0000 | +0.00 | -2.8e-04 | -2.4e-04 |
| V066e | R10 | 10.69140 | 11.70000 | 10.0000 | 0.0000 | +0.00 | 10.0000 | 0.0000 | +0.00 | -4.0e-04 | -3.4e-04 |
| V066e | R11 | 11.02978 | 12.30000 | 10.0000 | 0.0000 | +0.00 | 10.0000 | 0.0000 | +0.00 | -3.3e-04 | -2.9e-04 |
| V066e | R12 | 11.34465 | 12.90000 | 10.0000 | 0.0000 | +0.00 | 10.0000 | 0.0000 | +0.00 | -4.1e-04 | -3.7e-04 |
| V066e | R13 | 11.63709 | 13.50000 | 10.0000 | 0.0000 | +0.00 | 10.0000 | 0.0000 | +0.00 | -6.1e-06 | -5.5e-06 |
| V066e | R14 | 11.90806 | 14.10000 | 10.0000 | 0.0000 | +0.00 | 10.0000 | 0.0000 | +0.00 | -2.6e-04 | -2.4e-04 |
| V066e | R15 | 12.15837 | 14.70000 | 10.0000 | 0.0000 | +0.00 | 10.0000 | 0.0000 | +0.00 | -2.1e-04 | -1.9e-04 |
| V084a | R1 | 7.94872 | 6.78583 | -12.1211 | -2.1373 | -170.00 | -12.1211 | -2.1373 | -170.00 | +8.9e-16 | — |
| V084a | R2 | 8.57198 | 5.89572 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | +0.0e+00 | — |
| V084a | R3 | 9.19524 | 5.00562 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | +0.0e+00 | — |
| V084a | R4 | 9.81849 | 4.11552 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | +0.0e+00 | — |
| V084a | R5 | 10.44175 | 3.22541 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | +0.0e+00 | — |
| V084a | R6 | 11.06501 | 2.33531 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | +0.0e+00 | — |
| V084a | R7 | 11.68826 | 1.44521 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | +1.8e-15 | — |
| V084b | R1 | 6.47418 | 6.52582 | -2.5045 | -0.4416 | -170.00 | -2.5045 | -0.4416 | -170.00 | +0.0e+00 | — |
| V084b | R2 | 7.32428 | 5.67572 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | +0.0e+00 | — |
| V084b | R3 | 8.17438 | 4.82562 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | -1.8e-15 | — |
| V084b | R4 | 9.02449 | 3.97551 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | +0.0e+00 | — |
| V084b | R5 | 9.87459 | 3.12541 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | +0.0e+00 | — |
| V084b | R6 | 10.72470 | 2.27530 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | +0.0e+00 | — |
| V084b | R7 | 11.57480 | 1.42520 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | +0.0e+00 | — |
| V084c | R1 | 7.24869 | 6.66239 | -7.5557 | -1.3323 | -170.00 | -7.5557 | -1.3323 | -170.00 | +0.0e+00 | — |
| V084c | R2 | 7.97964 | 5.79128 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | +8.9e-16 | — |
| V084c | R3 | 8.71059 | 4.92017 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | +0.0e+00 | — |
| V084c | R4 | 9.44154 | 4.04905 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | +0.0e+00 | — |
| V084c | R5 | 10.17249 | 3.17794 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | +0.0e+00 | — |
| V084c | R6 | 10.90344 | 2.30682 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | -1.8e-15 | — |
| V084c | R7 | 11.63440 | 1.43571 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | +0.0e+00 | — |
| V084d | R1 | 8.59387 | 6.89958 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | +0.0e+00 | — |
| V084d | R2 | 9.11788 | 5.99198 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | +0.0e+00 | — |
| V084d | R3 | 9.64188 | 5.08438 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | +0.0e+00 | — |
| V084d | R4 | 10.16589 | 4.17677 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | +0.0e+00 | — |
| V084d | R5 | 10.68990 | 3.26917 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | +0.0e+00 | — |
| V084d | R6 | 11.21390 | 2.36157 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | +0.0e+00 | — |
| V084d | R7 | 11.73791 | 1.45396 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | +0.0e+00 | — |
| V084e | R1 | 9.19921 | 7.00632 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | +0.0e+00 | — |
| V084e | R2 | 9.63009 | 6.08230 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | +0.0e+00 | — |
| V084e | R3 | 10.06097 | 5.15827 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | +0.0e+00 | — |
| V084e | R4 | 10.49185 | 4.23425 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | +0.0e+00 | — |
| V084e | R5 | 10.92273 | 3.31022 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | +0.0e+00 | — |
| V084e | R6 | 11.35361 | 2.38620 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | +0.0e+00 | — |
| V084e | R7 | 11.78448 | 1.46218 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | +0.0e+00 | — |
| V084f | R1 | 9.77681 | 7.10817 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | +0.0e+00 | — |
| V084f | R2 | 10.11883 | 6.16847 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | +0.0e+00 | — |
| V084f | R3 | 10.46085 | 5.22878 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | +0.0e+00 | — |
| V084f | R4 | 10.80287 | 4.28909 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | +0.0e+00 | — |
| V084f | R5 | 11.14489 | 3.34940 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | +0.0e+00 | — |
| V084f | R6 | 11.48691 | 2.40970 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | +0.0e+00 | — |
| V084f | R7 | 11.82893 | 1.47001 | -12.8453 | -2.2650 | -170.00 | -12.8453 | -2.2650 | -170.00 | +0.0e+00 | — |
| V095c | P1 | 9.00000 | 2.31397 | 6.6852 | 8.3545 | +51.33 | 6.8170 | 8.2473 | +50.42 | +0.0e+00 | -5.5e-04 |

## Notas de conversión

- HAM1 (bishop/fixed, spencer/fixed): Hoek-Brown (F6.2, F6.8): ucs, gsi, mi y disturbance explícito; en bajo confinamiento cSlope extrapola la tangente de σ3 = 0 para σ'n <= sn(0), mientras ogs usa la envolvente completa hasta σt (E16q).
- V001-nc (spencer/search): búsqueda no circular (F6.4): nonCircularOptimization=true; ogs pide seeds=3, max_vertices=33, pero cSlope 0.1.0 no tiene parámetro equivalente y usa sus valores fijos por defecto (3 semillas, hasta 33 vértices).
- V001-nc (spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V001 (bishop/search, morgenstern_price/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V001 (morgenstern_price/search): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V002 (bishop/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V003 (bishop/search, spencer/search, janbu_corrected/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V004a (spencer/search, janbu_simplified/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V004b (janbu_simplified/search, spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V005 (bishop/search, spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V007b (janbu_simplified/search, spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V007c (janbu_simplified/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V008a (spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V008b (spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V010 (morgenstern_price/fixed): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V010 (morgenstern_price/fixed, bishop/fixed): refuerzos: fx y fy del oráculo en coordenadas del modelo; el binario cSlope 0.1.0 descarta también los activos comprimidos (along > 0), que ogs aplica (E14m-1): las filas de aceptación solo usan along < 0.
- V010b (bishop/fixed): refuerzos: fx y fy del oráculo en coordenadas del modelo; el binario cSlope 0.1.0 descarta también los activos comprimidos (along > 0), que ogs aplica (E14m-1): las filas de aceptación solo usan along < 0.
- V011a (bishop/fixed): refuerzos: fx y fy del oráculo en coordenadas del modelo; el binario cSlope 0.1.0 descarta también los activos comprimidos (along > 0), que ogs aplica (E14m-1): las filas de aceptación solo usan along < 0.
- V011b (bishop/fixed): refuerzos: fx y fy del oráculo en coordenadas del modelo; el binario cSlope 0.1.0 descarta también los activos comprimidos (along > 0), que ogs aplica (E14m-1): las filas de aceptación solo usan along < 0.
- V012 (bishop/fixed): refuerzos: fx y fy del oráculo en coordenadas del modelo; el binario cSlope 0.1.0 descarta también los activos comprimidos (along > 0), que ogs aplica (E14m-1): las filas de aceptación solo usan along < 0.
- V013a (bishop/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V013b (bishop/search): pilotes y tablestacas: location "slip-surface" (sin efecto con fuerza constante, X17 §3); la tablestaca va con spacing 1, force por metro y wall true.
- V013b (bishop/search): pilotes Ito-Matsui (E15i): diameter sin force, location centroid o slip-surface y las capacidades shearCapacity y momentCapacity por pilote; cSlope aplica el piso de φ = 0 y la tensión efectiva.
- V013b (bishop/search): refuerzos: fx y fy del oráculo en coordenadas del modelo; el binario cSlope 0.1.0 descarta también los activos comprimidos (along > 0), que ogs aplica (E14m-1): las filas de aceptación solo usan along < 0.
- V013b (bishop/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V013c (bishop/search): pilotes y tablestacas: location "slip-surface" (sin efecto con fuerza constante, X17 §3); la tablestaca va con spacing 1, force por metro y wall true.
- V013c (bishop/search): pilotes Ito-Matsui (E15i): diameter sin force, location centroid o slip-surface y las capacidades shearCapacity y momentCapacity por pilote; cSlope aplica el piso de φ = 0 y la tensión efectiva.
- V013c (bishop/search): refuerzos: fx y fy del oráculo en coordenadas del modelo; el binario cSlope 0.1.0 descarta también los activos comprimidos (along > 0), que ogs aplica (E14m-1): las filas de aceptación solo usan along < 0.
- V013c (bishop/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V013d (bishop/search): pilotes y tablestacas: location "slip-surface" (sin efecto con fuerza constante, X17 §3); la tablestaca va con spacing 1, force por metro y wall true.
- V013d (bishop/search): pilotes Ito-Matsui (E15i): diameter sin force, location centroid o slip-surface y las capacidades shearCapacity y momentCapacity por pilote; cSlope aplica el piso de φ = 0 y la tensión efectiva.
- V013d (bishop/search): refuerzos: fx y fy del oráculo en coordenadas del modelo; el binario cSlope 0.1.0 descarta también los activos comprimidos (along > 0), que ogs aplica (E14m-1): las filas de aceptación solo usan along < 0.
- V013d (bishop/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V013e (bishop/search): pilotes y tablestacas: location "slip-surface" (sin efecto con fuerza constante, X17 §3); la tablestaca va con spacing 1, force por metro y wall true.
- V013e (bishop/search): pilotes Ito-Matsui (E15i): diameter sin force, location centroid o slip-surface y las capacidades shearCapacity y momentCapacity por pilote; cSlope aplica el piso de φ = 0 y la tensión efectiva.
- V013e (bishop/search): refuerzos: fx y fy del oráculo en coordenadas del modelo; el binario cSlope 0.1.0 descarta también los activos comprimidos (along > 0), que ogs aplica (E14m-1): las filas de aceptación solo usan along < 0.
- V013e (bishop/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V014 (janbu_corrected/fixed, spencer/fixed): refuerzos: fx y fy del oráculo en coordenadas del modelo; el binario cSlope 0.1.0 descarta también los activos comprimidos (along > 0), que ogs aplica (E14m-1): las filas de aceptación solo usan along < 0.
- V015 (janbu_corrected/fixed, janbu_simplified/fixed): pilotes y tablestacas: location "slip-surface" (sin efecto con fuerza constante, X17 §3); la tablestaca va con spacing 1, force por metro y wall true.
- V015 (janbu_corrected/fixed, janbu_simplified/fixed): refuerzos: fx y fy del oráculo en coordenadas del modelo; el binario cSlope 0.1.0 descarta también los activos comprimidos (along > 0), que ogs aplica (E14m-1): las filas de aceptación solo usan along < 0.
- V016b (bishop/fixed, spencer/fixed): refuerzos: fx y fy del oráculo en coordenadas del modelo; el binario cSlope 0.1.0 descarta también los activos comprimidos (along > 0), que ogs aplica (E14m-1): las filas de aceptación solo usan along < 0.
- V018 (morgenstern_price/fixed): Morgenstern-Price con la función interslice data-point-specified (kebab-case de cSlope).
- V019 (spencer/search, bishop/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V020 (spencer/search, bishop/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V021a (morgenstern_price/fixed): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V021b (morgenstern_price/fixed): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V021c (morgenstern_price/fixed): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V021d (morgenstern_price/fixed): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V021e (morgenstern_price/fixed): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V021f (morgenstern_price/fixed): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V021g (morgenstern_price/fixed): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V022a (morgenstern_price/fixed): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V022b (morgenstern_price/fixed): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V025 (bishop/search, spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V026-nc (spencer/search): búsqueda no circular (F6.4): nonCircularOptimization=true; ogs pide seeds=3, max_vertices=33, pero cSlope 0.1.0 no tiene parámetro equivalente y usa sus valores fijos por defecto (3 semillas, hasta 33 vértices).
- V026-nc (spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V026 (bishop/search, spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V027 (spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V028 (spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V029 (bishop/search, spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V030 (bishop/search, spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V032b (bishop/search, spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V033-nc (spencer/search): búsqueda no circular (F6.4): nonCircularOptimization=true; ogs pide seeds=3, max_vertices=33, pero cSlope 0.1.0 no tiene parámetro equivalente y usa sus valores fijos por defecto (3 semillas, hasta 33 vértices).
- V033-nc (spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V033 (bishop/search, spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V034a-nc (spencer/search): búsqueda no circular (F6.4): nonCircularOptimization=true; ogs pide seeds=3, max_vertices=33, pero cSlope 0.1.0 no tiene parámetro equivalente y usa sus valores fijos por defecto (3 semillas, hasta 33 vértices).
- V034a-nc (spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V034a (bishop/search, spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V034b-nc (spencer/search): búsqueda no circular (F6.4): nonCircularOptimization=true; ogs pide seeds=3, max_vertices=33, pero cSlope 0.1.0 no tiene parámetro equivalente y usa sus valores fijos por defecto (3 semillas, hasta 33 vértices).
- V034b-nc (spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V034b (bishop/search, spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V035a (morgenstern_price/fixed): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V035a (morgenstern_price/fixed): refuerzos: fx y fy del oráculo en coordenadas del modelo; el binario cSlope 0.1.0 descarta también los activos comprimidos (along > 0), que ogs aplica (E14m-1): las filas de aceptación solo usan along < 0.
- V036a-nc (spencer/search): búsqueda no circular (F6.4): nonCircularOptimization=true; ogs pide seeds=3, max_vertices=33, pero cSlope 0.1.0 no tiene parámetro equivalente y usa sus valores fijos por defecto (3 semillas, hasta 33 vértices).
- V036a-nc (spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V036a (bishop/search, spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V036b (bishop/search, spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V036c-nc (spencer/search): búsqueda no circular (F6.4): nonCircularOptimization=true; ogs pide seeds=3, max_vertices=33, pero cSlope 0.1.0 no tiene parámetro equivalente y usa sus valores fijos por defecto (3 semillas, hasta 33 vértices).
- V036c-nc (spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V036c (bishop/search, spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V036d-nc (spencer/search): búsqueda no circular (F6.4): nonCircularOptimization=true; ogs pide seeds=3, max_vertices=33, pero cSlope 0.1.0 no tiene parámetro equivalente y usa sus valores fijos por defecto (3 semillas, hasta 33 vértices).
- V036d-nc (spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V036d (bishop/search, spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V037 (bishop/search, spencer/search): refuerzos: fx y fy del oráculo en coordenadas del modelo; el binario cSlope 0.1.0 descarta también los activos comprimidos (along > 0), que ogs aplica (E14m-1): las filas de aceptación solo usan along < 0.
- V037 (bishop/search, spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V038 (bishop/search, spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V038b (spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V039 (spencer/search): búsqueda no circular (F6.4): nonCircularOptimization=true; ogs pide seeds=3, max_vertices=33, pero cSlope 0.1.0 no tiene parámetro equivalente y usa sus valores fijos por defecto (3 semillas, hasta 33 vértices).
- V039 (spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V040 (bishop/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V041a-nc (spencer/search): búsqueda no circular (F6.4): nonCircularOptimization=true; ogs pide seeds=3, max_vertices=33, pero cSlope 0.1.0 no tiene parámetro equivalente y usa sus valores fijos por defecto (3 semillas, hasta 33 vértices).
- V041a-nc (spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V041a (bishop/search, spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V041b-nc (spencer/search): búsqueda no circular (F6.4): nonCircularOptimization=true; ogs pide seeds=3, max_vertices=33, pero cSlope 0.1.0 no tiene parámetro equivalente y usa sus valores fijos por defecto (3 semillas, hasta 33 vértices).
- V041b-nc (spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V041b (bishop/search, spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V044 (morgenstern_price/fixed): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V044b (morgenstern_price/fixed): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V045 (morgenstern_price/fixed): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V046a (morgenstern_price/fixed): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V046b (morgenstern_price/fixed): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V046c (morgenstern_price/fixed): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V047a (bishop/search, spencer/search, janbu_corrected/search, morgenstern_price/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V047a (morgenstern_price/search): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V047b (bishop/search, morgenstern_price/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V047b (morgenstern_price/search): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V048 (bishop/search, spencer/search, janbu_corrected/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V049 (bishop/search, spencer/search, janbu_corrected/search, morgenstern_price/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V049 (morgenstern_price/search): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V050a (morgenstern_price/fixed): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V050b (spencer/search): búsqueda no circular (F6.4): nonCircularOptimization=true; ogs pide seeds=3, max_vertices=33, pero cSlope 0.1.0 no tiene parámetro equivalente y usa sus valores fijos por defecto (3 semillas, hasta 33 vértices).
- V050b (spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V051 (spencer/search): búsqueda no circular (F6.4): nonCircularOptimization=true; ogs pide seeds=3, max_vertices=33, pero cSlope 0.1.0 no tiene parámetro equivalente y usa sus valores fijos por defecto (3 semillas, hasta 33 vértices).
- V051 (spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V052a (bishop/search, spencer/search, janbu_corrected/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V052b (morgenstern_price/fixed): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V053 (spencer/search): búsqueda no circular (F6.4): nonCircularOptimization=true; ogs pide seeds=3, max_vertices=33, pero cSlope 0.1.0 no tiene parámetro equivalente y usa sus valores fijos por defecto (3 semillas, hasta 33 vértices).
- V053 (spencer/search): búsqueda global (F7.1): analysis.search.non_circular.global no tiene equivalente en cSlope 0.1.0; se omite y cSlope corre su propia optimización no circular.
- V053 (spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V054 (bishop/search, spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V055 (spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V057a (spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V057b (spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V058 (spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V059a (spencer/search): búsqueda no circular (F6.4): nonCircularOptimization=true; ogs pide seeds=3, max_vertices=33, pero cSlope 0.1.0 no tiene parámetro equivalente y usa sus valores fijos por defecto (3 semillas, hasta 33 vértices).
- V059a (spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V059b (spencer/search): búsqueda no circular (F6.4): nonCircularOptimization=true; ogs pide seeds=3, max_vertices=33, pero cSlope 0.1.0 no tiene parámetro equivalente y usa sus valores fijos por defecto (3 semillas, hasta 33 vértices).
- V059b (spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V059c (spencer/search): búsqueda no circular (F6.4): nonCircularOptimization=true; ogs pide seeds=3, max_vertices=33, pero cSlope 0.1.0 no tiene parámetro equivalente y usa sus valores fijos por defecto (3 semillas, hasta 33 vértices).
- V059c (spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V060a (bishop/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V061 (morgenstern_price/fixed): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V063 (spencer/search, bishop/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V064 (bishop/fixed): refuerzos: fx y fy del oráculo en coordenadas del modelo; el binario cSlope 0.1.0 descarta también los activos comprimidos (along > 0), que ogs aplica (E14m-1): las filas de aceptación solo usan along < 0.
- V065 (spencer/fixed): refuerzos: fx y fy del oráculo en coordenadas del modelo; el binario cSlope 0.1.0 descarta también los activos comprimidos (along > 0), que ogs aplica (E14m-1): las filas de aceptación solo usan along < 0.
- V066a (bishop/fixed): refuerzos: fx y fy del oráculo en coordenadas del modelo; el binario cSlope 0.1.0 descarta también los activos comprimidos (along > 0), que ogs aplica (E14m-1): las filas de aceptación solo usan along < 0.
- V066b (spencer/fixed): refuerzos: fx y fy del oráculo en coordenadas del modelo; el binario cSlope 0.1.0 descarta también los activos comprimidos (along > 0), que ogs aplica (E14m-1): las filas de aceptación solo usan along < 0.
- V066c (bishop/fixed): refuerzos: fx y fy del oráculo en coordenadas del modelo; el binario cSlope 0.1.0 descarta también los activos comprimidos (along > 0), que ogs aplica (E14m-1): las filas de aceptación solo usan along < 0.
- V066e (bishop/fixed): refuerzos: fx y fy del oráculo en coordenadas del modelo; el binario cSlope 0.1.0 descarta también los activos comprimidos (along > 0), que ogs aplica (E14m-1): las filas de aceptación solo usan along < 0.
- V067 (bishop/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V069a (bishop/search, spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V070 (bishop/search, spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V071b (bishop/search, spencer/search, janbu_simplified/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V072b (bishop/search, spencer/search, janbu_simplified/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V073 (bishop/search, spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V078 (morgenstern_price/fixed): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V080 (morgenstern_price/fixed): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V082a (morgenstern_price/fixed): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V082b (morgenstern_price/fixed): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V084a (janbu_corrected/fixed): cargas lineales: el ángulo va sin cambio a cSlope (positivo hacia +x del modelo, también en rtl; cSlope espeja la geometría rtl y el ángulo internamente).
- V084a (janbu_corrected/fixed): refuerzos: fx y fy del oráculo en coordenadas del modelo; el binario cSlope 0.1.0 descarta también los activos comprimidos (along > 0), que ogs aplica (E14m-1): las filas de aceptación solo usan along < 0.
- V084b (janbu_corrected/fixed): cargas lineales: el ángulo va sin cambio a cSlope (positivo hacia +x del modelo, también en rtl; cSlope espeja la geometría rtl y el ángulo internamente).
- V084b (janbu_corrected/fixed): refuerzos: fx y fy del oráculo en coordenadas del modelo; el binario cSlope 0.1.0 descarta también los activos comprimidos (along > 0), que ogs aplica (E14m-1): las filas de aceptación solo usan along < 0.
- V084c (janbu_corrected/fixed): cargas lineales: el ángulo va sin cambio a cSlope (positivo hacia +x del modelo, también en rtl; cSlope espeja la geometría rtl y el ángulo internamente).
- V084c (janbu_corrected/fixed): refuerzos: fx y fy del oráculo en coordenadas del modelo; el binario cSlope 0.1.0 descarta también los activos comprimidos (along > 0), que ogs aplica (E14m-1): las filas de aceptación solo usan along < 0.
- V084d (janbu_corrected/fixed): cargas lineales: el ángulo va sin cambio a cSlope (positivo hacia +x del modelo, también en rtl; cSlope espeja la geometría rtl y el ángulo internamente).
- V084d (janbu_corrected/fixed): refuerzos: fx y fy del oráculo en coordenadas del modelo; el binario cSlope 0.1.0 descarta también los activos comprimidos (along > 0), que ogs aplica (E14m-1): las filas de aceptación solo usan along < 0.
- V084e (janbu_corrected/fixed): cargas lineales: el ángulo va sin cambio a cSlope (positivo hacia +x del modelo, también en rtl; cSlope espeja la geometría rtl y el ángulo internamente).
- V084e (janbu_corrected/fixed): refuerzos: fx y fy del oráculo en coordenadas del modelo; el binario cSlope 0.1.0 descarta también los activos comprimidos (along > 0), que ogs aplica (E14m-1): las filas de aceptación solo usan along < 0.
- V084f (janbu_corrected/fixed): cargas lineales: el ángulo va sin cambio a cSlope (positivo hacia +x del modelo, también en rtl; cSlope espeja la geometría rtl y el ángulo internamente).
- V084f (janbu_corrected/fixed): refuerzos: fx y fy del oráculo en coordenadas del modelo; el binario cSlope 0.1.0 descarta también los activos comprimidos (along > 0), que ogs aplica (E14m-1): las filas de aceptación solo usan along < 0.
- V086b-auto (spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V086b (spencer/search, morgenstern_price/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V086b (morgenstern_price/search): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V086c (spencer/search, morgenstern_price/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V086c (morgenstern_price/search): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V086d (spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V086e (spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V088 (morgenstern_price/fixed): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V089 (morgenstern_price/fixed): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V090 (morgenstern_price/fixed): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V091 (morgenstern_price/fixed): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V092 (morgenstern_price/fixed): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V093-nc (spencer/search, janbu_simplified/search): búsqueda no circular (F6.4): nonCircularOptimization=true; ogs pide seeds=3, max_vertices=33, pero cSlope 0.1.0 no tiene parámetro equivalente y usa sus valores fijos por defecto (3 semillas, hasta 33 vértices).
- V093-nc (spencer/search, janbu_simplified/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V093 (bishop/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V094 (spencer/search, morgenstern_price/search): búsqueda no circular (F6.4): nonCircularOptimization=true; ogs pide seeds=3, max_vertices=33, pero cSlope 0.1.0 no tiene parámetro equivalente y usa sus valores fijos por defecto (3 semillas, hasta 33 vértices).
- V094 (spencer/search, morgenstern_price/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V094 (morgenstern_price/search): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V095c (bishop/fixed): pilotes y tablestacas: location "slip-surface" (sin efecto con fuerza constante, X17 §3); la tablestaca va con spacing 1, force por metro y wall true.
- V095c (bishop/fixed): refuerzos: fx y fy del oráculo en coordenadas del modelo; el binario cSlope 0.1.0 descarta también los activos comprimidos (along > 0), que ogs aplica (E14m-1): las filas de aceptación solo usan along < 0.
- V096a (bishop/search, spencer/search, morgenstern_price/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V096a (morgenstern_price/search): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V096b (bishop/search, spencer/search, morgenstern_price/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V096b (morgenstern_price/search): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V096d (morgenstern_price/fixed): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V096e (morgenstern_price/fixed): Morgenstern-Price con la función interslice half-sine (kebab-case de cSlope).
- V098-nc (spencer/search): búsqueda no circular (F6.4): nonCircularOptimization=true; ogs pide seeds=3, max_vertices=33, pero cSlope 0.1.0 no tiene parámetro equivalente y usa sus valores fijos por defecto (3 semillas, hasta 33 vértices).
- V098-nc (spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V098 (spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V100-nc (janbu_simplified/search): búsqueda no circular (F6.4): nonCircularOptimization=true; ogs pide seeds=3, max_vertices=33, pero cSlope 0.1.0 no tiene parámetro equivalente y usa sus valores fijos por defecto (3 semillas, hasta 33 vértices).
- V100-nc (janbu_simplified/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V100 (bishop/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V101 (bishop/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V102a-nc (spencer/search): búsqueda no circular (F6.4): nonCircularOptimization=true; ogs pide seeds=3, max_vertices=33, pero cSlope 0.1.0 no tiene parámetro equivalente y usa sus valores fijos por defecto (3 semillas, hasta 33 vértices).
- V102a-nc (spencer/search): sismo pseudoestático kh=0.432, kv=0: kh en el sentido del deslizamiento, kv>0 hacia abajo (misma convención en cSlope, ltr y rtl).
- V102a-nc (spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V102a (spencer/search, bishop/search): sismo pseudoestático kh=0.432, kv=0: kh en el sentido del deslizamiento, kv>0 hacia abajo (misma convención en cSlope, ltr y rtl).
- V102a (spencer/search, bishop/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V102b-nc (spencer/search): búsqueda no circular (F6.4): nonCircularOptimization=true; ogs pide seeds=3, max_vertices=33, pero cSlope 0.1.0 no tiene parámetro equivalente y usa sus valores fijos por defecto (3 semillas, hasta 33 vértices).
- V102b-nc (spencer/search): sismo pseudoestático kh=0.132, kv=0: kh en el sentido del deslizamiento, kv>0 hacia abajo (misma convención en cSlope, ltr y rtl).
- V102b-nc (spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V102b (spencer/search, bishop/search): sismo pseudoestático kh=0.132, kv=0: kh en el sentido del deslizamiento, kv>0 hacia abajo (misma convención en cSlope, ltr y rtl).
- V102b (spencer/search, bishop/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V103 (spencer/search): búsqueda no circular (F6.4): nonCircularOptimization=true; ogs pide seeds=3, max_vertices=33, pero cSlope 0.1.0 no tiene parámetro equivalente y usa sus valores fijos por defecto (3 semillas, hasta 33 vértices).
- V103 (spencer/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).
- V104a (bishop/search): search: cSlope's own search (not ogs' grid); iterations taken from the ogs grid size (8000); minFailureDist = min_width (cSlope measures entry-exit distance).

## Reproducir

```
uv run --python 3.13 --no-project --with cslope==0.1.0 --with shapely \
  python verification/harness/run.py --cases DIR --ogs PATH_BINARIO_OGS --out DIR
```
