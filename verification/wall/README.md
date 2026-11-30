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
