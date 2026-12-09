# Oráculo público del muro berlinés (`verification/wall`)

`oraculo.py` es una segunda implementación de las ecuaciones de la Parte 1 del diseño de muros (contrato
`briefs/08_CONTRATOS_MB.md`, §2). Usa solo la biblioteca estándar de Python.

## Regenerar el fixture

```
python3 verification/wall/oraculo.py --out crates/ogs-wall/tests/data/oraculo_mb.json
```

El script escribe el fixture en la ruta indicada, imprime las comprobaciones y termina con
`18/18 comprobaciones; …` (código 0). `test_oraculo_mb.py` regenera el fixture en un directorio temporal y lo
compara byte a byte con el versionado.

## Qué es publicado y qué es regresión

- **O1, publicado (FHWA-IF-99-015, apéndice A, Ejemplo de Diseño 1):** presiones, cargas, largos libres,
  requisito de bulbo, módulo de sección y capacidad de los torones, con las tolerancias relativas de la guía.
- **O4, regresión entre implementaciones (caso sintético S1):** datos inventados, con el diseño completo
  y el barrido de 45 alternativas. Compara el motor de `ogs-wall` con este oráculo.

## Regresión privada

Existe una regresión adicional fuera del repositorio (contrato §6.3). Este directorio no contiene ni sus
datos ni su nombre.

## Parte 2: muro en voladizo, empujes sísmicos y tablestaca

`oraculo_t1.py` es el oráculo público de la Parte 2 (contrato, §P2), con las extensiones de sobrecarga en el muro
en voladizo y de roce explícito en las interfaces (D14 y D15). Regenera su fixture con:

```
python3 verification/wall/oraculo_t1.py --out crates/ogs-wall/tests/data/oraculo_mb2.json
```

El fixture trae ocho bloques y la última línea de la salida es `47/47 comprobaciones; …` (código 0).

- **Publicados:** Kramer (1996), ejemplo 11.1 (O6); Das, tablestaca en voladizo en suelo granular (O7); Craig,
  *Soil Mechanics*, 7.ª ed., ejemplo 6.4 (O12); BS 8110, ejemplo 3.16, fuente secundaria (O13); ASDIP,
  *Cantilever Stability Example* (O14), convertido a SI.
- **Regresión entre implementaciones:** `sintetico_s2_muro`, `sintetico_s3_tablestaca` y `sintetico_s3_seco`
  (O10). Datos inventados.
- **Documentos `.ogw.json` v0.2** en `crates/ogs-wall/tests/data/`, uno por bloque. `test_oraculo_mb2.py` comprueba
  que sus entradas son las del bloque, que los cuatro bloques heredados no cambian (sha256) y que el fixture se
  regenera byte a byte.

## Parte 3: muro continuo anclado (0.3)

`oraculo_mb3.py` reúne las cifras publicadas de los seis casos 0.3 (FHWA ej. 1, Das 9.5, NYSDOT GDP-11 ap. F, Das 10.3,
USS p. 116 y Caltrans 10-2): cada una con su valor, la tolerancia de las pruebas del motor, la ruta de su valor en el informe de
`ogs wall` y la fuente con su página. `tools/gen_cases.py` lo lee y genera `cases/*.json`; `test_oraculo_mb3.py` lo comprueba.

```
env -u PYTHONPATH -u PYTHONHOME python3 verification/wall/oraculo_mb3.py --out "$TMPDIR/oraculo_mb3.json"
```

Los documentos son `crates/ogs-wall/tests/data/mb3e_*.ogw.json` (copia byte a byte en `apps/web/src/wall/examples/`);
`tools/test_mb3e_documentos.py` fija que son los datos de `mb3a_*` y de `prototypes/test_mb3_basal_proto.py` y, con el CLI
(`OGS_BIN`), que cada cifra cumple su tolerancia. Solo cifras y páginas: ningún texto de los libros.
