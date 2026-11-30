# Plan del bloque MB: diseño de muros

Bloque posterior a la v0.7.0. Agrega a OpenGeoSlide un módulo de **diseño de muros**, separado del motor de
equilibrio límite: un crate nuevo, `crates/ogs-wall`, que lee su propio documento `.ogw.json` y entrega un informe
JSON con las hipótesis, las fuentes y los avisos. El motor `ogs-core` y el formato `.ogs.json` no cambian.

El contrato normativo es [`briefs/08_CONTRATOS_MB.md`](../../briefs/08_CONTRATOS_MB.md): ecuaciones, formato,
errores, avisos, oráculos y propiedad de archivos.

## Alcance

- **Parte 1 (formato 0.1):** muro berlinés (pilas y entablado) permanente con dos filas de anclajes en arena seca:
  diagrama aparente de FHWA y cargas tributarias, largo libre y bulbo de cada anclaje, torones, perfil de la pila y
  empotramiento por Broms, y un barrido de espaciamientos e inclinaciones con su óptimo, el aviso de empate cercano y
  la sensibilidad al redondeo del bulbo.
- **Parte 2 (formato 0.2):** muro en voladizo (deslizamiento y volcamiento con Rankine y Coulomb), empuje sísmico de
  Mononobe-Okabe y de Seed y Whitman, y tablestaca en voladizo en arena (presiones netas, ficha y momento máximo).
- **Fuera de alcance:** arcillas, agua tras el muro (salvo la tablestaca con el mismo nivel a ambos lados), sismo en
  el muro berlinés, una fila o más de dos filas de anclajes, Wang-Reese, capacidad axial de las pilas, entablado,
  vigas de reparto, etapas constructivas, deformaciones y optimización por costo. El diseño **no** es una
  verificación de obra: el informe lo dice siempre (`structural_checks_not_covered`).

## Oráculos

- **Publicados:** FHWA-IF-99-015 (GEC 4), apéndice A, Ejemplo de Diseño 1; Kramer (1996), ejemplo 11.1; Das,
  tablestaca en voladizo en suelo granular.
- **Método independiente:** el motor de equilibrio límite reproduce los empujes de Rankine y de Mononobe-Okabe.
- **Regresión entre dos implementaciones:** casos sintéticos S1, S2 y S3 (`verification/wall/`).
- Una regresión adicional contra un caso académico se corre fuera del repositorio (contrato, §6.3).

## Etapas

| Etapa | Paquetes | Rama |
|---|---|---|
| 0 | Reconocimiento, exploración de la web (X45) y de ejemplos publicados (X46), contrato, oráculo público y fixture (P0.5) | `mb-integracion` |
| 1 | Motor de la Parte 1: tipos y validación (M1), presiones (M2), anclajes (M3), pilas (M4), barrido (M5), informe (M6) | `mb-m1` … `mb-m6` |
| 2 | CLI `ogs wall` (C1), WASM (C2), esquema, documentación y ejemplo (C3) | |
| 3 | Web (W1 a W6) | |
| 4 | Exportación de un diseño a `.ogs.json` para revisar la estabilidad global (L1) | |
| 5 | Python, documentos y revisión adversarial | |
| 6 | Parte 2: contrato (T0.1), empujes (E1, E2), muro en voladizo (V1, V2), tablestaca (S1, S2), tipos e interfaces (X1 a X4), web (WT1 a WT4) | |

Nada se publica sin el «sube» del usuario.

## Herramientas

- Puertas completas: `~/.hermes/profiles/open-geoslide/skills/software-development/slope-stability-lem-engine/scripts/opengeoslide-gates.sh`
- Puertas de una rama web: `…/slope-stability-lem-engine/scripts/opengeoslide-web-gates.sh`
- Regresión de Chrome: `…/slope-stability-lem-engine/scripts/opengeoslide-chrome-regression.sh`
- Cadena del release: `…/slope-stability-lem-engine/scripts/opengeoslide-release-chain.sh`
- Panel de escritores: `~/.hermes/profiles/open-geoslide/skills/software-development/delegated-codebase-orchestration/scripts/writers-panel.py`
- Binario base de identidad (0.7.0): `~/archivos/opengeoslide-wt/_coord-bin/v0.7.0/ogs`
