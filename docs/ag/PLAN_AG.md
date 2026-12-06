# Bloque AG · Agua: plan y arbitraje de la exploración

> Bloque B2 del plan de paridad (`.hermes/plans/2026-12-02_163607-paridad-slope.md`, fuera del repo). Rama
> `ag-integracion` desde el candidato `30805243` (M2 + MB + MB-F, formato v0.9 sin publicar). Coordinador: Hermes.
> Ninguna publicación sin el «sube» explícito del usuario.

## Objetivo

Cerrar las brechas de **presión de poros** y de **desembalse rápido** frente a la ficha técnica de Slide2 (hoy ~3/8 y
0/4), con verificación pública contra cSlope 0.1.0, xslope 1.1.0, el apéndice G del USACE EM 1110-2-1902 (2003) y los
manuales públicos de verificación de Slide2 y SLOPE/W. El flujo por elementos finitos queda fuera (`docs/propuesta.md`
§7): se interopera importando su resultado como grilla.

## Exploración (X52-X55, Haiku 5.5 `high`)

| ID | Tema | Archivo |
|---|---|---|
| X52 | Oráculos y casos publicados | `docs/ag/exploracion/X52.md` |
| X53 | Métodos desde la fuente primaria | `docs/ag/exploracion/X53.md` |
| X54 | Motor, formato v0.10, web y costo | `docs/ag/exploracion/X54.md` |
| X55 | Práctica minera y prioridad | `docs/ag/exploracion/X55.md` |

## Arbitraje del coordinador (A1-A12)

Cada decisión cita su fuente. Las marcadas «[cond. X56]» o «[cond. X57]» las cierra el prototipo correspondiente con
cifras del oráculo, en una enmienda numerada antes de la ola 1.

- **A1 · Dos sub-fases.** **AG-1, presión:** piezométricas por material (con «seco»), Hu por material (constante o
  `auto` = cos²α), grilla de presiones importada y B̄ por carga. **AG-2, desembalse:** Duncan-Wright-Wong de 3 etapas
  (por omisión), USACE 1970 de 2 etapas y desembalse con B̄. Orden por checks que el oráculo confirma: AG-1 desbloquea
  V104b-d (B̄, cSlope), V066d (piezométrica por material, cSlope), los checks de V051 y V082a-d con corrección de
  freática (cSlope `phreatic-correction`), Slide2 #27 (Hu automático) y #10-#13 (grilla); AG-2, el ejemplo del USACE
  (etapa 2 1,52; etapa 3 1,44; 1970 1,35), Slide2 #95-#99 (filas DWW y 1970), el ejemplo por etapas de SLOPE/W (1,03,
  1,55 y 1,05) y Slide2 #100-#101 (B̄, Morgenstern 1963). Formato: AG-1 en v0.10; AG-2 en v0.10 si AG-1 no se ha
  publicado cuando AG-2 congele sus tipos, y si no en v0.11 (precedente: el rol de MB-F en v0.9).
- **A2 · `ru` conserva su precedencia** sobre la piezométrica en su material (identidad con el candidato; X54 R2). El
  exceso por B̄ y por cargas es **aditivo** sobre la u base que corresponda (cSlope `slices.rs` 684-706; X52 §1.1), con
  `ru` incluido (V104d).
- **A3 · Agua libre:** solo `water.piezometric_line` (la línea por defecto, equivalente al *Water Table* de Slide2)
  define el agua embalsada; las líneas por material definen solo u y la columna γsat de ese material (X54 §3.1;
  identidad con v0.9). [cond. X56: confirmar contra cSlope `freeWater` y la ayuda de Slide2 que ningún caso publicado
  necesite agua libre desde otra línea.]
- **A4 · Hu por material:** número ≥ 0 (1 por omisión, idéntico bit a bit a hoy) o `"auto"` = cos²α, con α la
  pendiente de la línea del material sobre el punto medio de la base (SLOPE/W §6.2.1 ec. 58, verificado; manual de
  Slide2 problema #27: «a correction for the inclination of the phreatic surface»; cSlope `porePressureHead:
  phreatic-correction`). **Se descarta** la propuesta de X54 de tratar Hu como alias de `ru`: `ru` se refiere a la
  sobrecarga y Hu a la carga de agua (X55 §3.1). `hu` con `ru` en el mismo material: error de validación. [cond. X56:
  segmento que define α en un vértice de la línea, y valor en el borde.]
- **A5 · Grilla:** solo puntos dentro del documento (el motor no lee archivos); tipo obligatorio entre carga total,
  carga de presión y presión de poros (Slide2 *Water Pressure Grid*); interpolación explícita; **nada de extrapolación
  silenciosa**: fuera de la envolvente, política declarada en el documento (Slide2 usa un método secundario; X53 §4.1).
  Presiones negativas de la grilla se recortan a 0 (sin succión en este bloque). [cond. X56: método por omisión (TIN
  lineal, spline de placa delgada o IDW) según qué reproduce Slide2 #10-#13 y la identidad «grilla desde una línea»;
  política fuera de la envolvente; regla de Slide2 «con *Water Table*, u = 0 sobre ella y la grilla debajo»;
  procedencia de los puntos de #10-#13 (si solo existen en los archivos de Slide2, no entran al repo).]
- **A6 · B̄:** Δu = B̄·Δσv, solo componente vertical, sin sismo (E7); fuentes de Δσv: el peso de los materiales marcados
  como relleno sobre la base y las cargas verticales que se declaren (Slide2 *Excess Pore Pressure*; SLOPE/W §6.4
  ec. 61; cSlope `bBar`/`bBarLoad` y `udls[].excessPorePressure`). B̄ = 0 es neutral bit a bit. [cond. X56: la forma de
  los campos que reproduce V104b-d con el oráculo a ≤ 0,1 % en su círculo crítico, y la regla «sin exceso donde la u
  inicial es ≤ 0» (Slide2 y SLOPE/W la exigen; medir si cSlope la aplica y qué cambia en V104b-d).]
- **A7 · Desembalse (AG-2):** procedimiento del USACE EM 1110-2-1902 (2003), apéndice G, ecuaciones G-1 a G-19
  (normativas; X53 §1). DWW de 3 etapas por omisión (§G-1.b lo recomienda); σ′fc = normal efectiva en el plano de
  falla en consolidación (verificado con G-8 y G-11); Kc acotado a [1, Kf] con aviso, nunca en silencio; fallback de
  interpolación degenerada solo con aviso; etapa 3 según §G-3.d; FS final = etapa 3 si se activa, si no etapa 2; carga
  de agua externa por etapa. El método de 1970 sigue al USACE (§G-2, σ′c de la etapa 1) y documenta la diferencia con
  la ayuda de Slide2. Desembalse con B̄ según Slide2. **Lowe-Karafiath se difiere** (sin fuente primaria; el USACE dice
  que su forma es la modificada). [cond. X57: todas las cifras de aceptación, la discrepancia de cSlope (+7 % en
  Slide2 #96 frente a xslope −0,6 %) y la cota El. 103 / El. 110 del ejemplo.]
- **A8 · Identidad y neutralidad (gates):** sin campos v0.10, salida idéntica byte a byte al candidato (con la versión
  del motor normalizada; base: 184 modelos de X54); `hu: 1` en todos los materiales, `bbar: 0`, y una sola línea por
  material igual a la por defecto: idénticos bit a bit; grilla generada desde una línea: FS dentro del error de
  interpolación; desembalse sin materiales no drenados y nivel final = inicial: idéntico al estático; con materiales no
  drenados: FS ≤ estático (forma acotada; X52 §5, X53 §5.3, X55).
- **A9 · Defectos preexistentes de X54 (D1, D2).** D1: el pilote de Ito-Matsui en un material con `ru` bajo agua
  embalsada suma el peso del agua a σ′v sin su u (`reinforcement.rs` 1494-1513), contra la regla `(1 − ru)·V` del
  rebanado. [cond. X56: reproducir con un modelo y medir el efecto en el FS.] Si se confirma, existe desde la v0.5: la
  decisión de corregirlo ahora o declararlo es del usuario. D2: el orden de regiones de la búsqueda global ignora la
  piezométrica (`global.rs:83`): solo afecta el alcance de la búsqueda; se documenta.
- **A10 · M2:** `piezometric_shift` nombra la línea cuando hay más de una; grillas, Hu y B̄ no son variables aleatorias
  en v0.10 (se declara).
- **A11 · Corrección del brief:** «desembalse con nivel final = inicial reproduce el estático» vale solo sin materiales
  no drenados (A8).
- **A12 · φᵇ sale del bloque** y pasa a B6 (leyes de resistencia; Slide2 la lista entre sus *strength models*): no hay
  checks publicados en equilibrio límite (0 de 286 problemas de Slide2; 0 en cSlope), no hay uso minero documentado
  (X55) y solo sube el FS. La evidencia de los dos oráculos queda en X52 §1. Fuera también: *waternet* y
  `earlierStage` de cSlope (sin equivalente en Slide2), Vanapalli (solo transitorio en Slide2).

## Prototipos (antes de congelar la física)

Brief común `briefs/AG_prototipos.md`. **X56** (AG-1, Sonnet 5.5 `high`) y **X57** (AG-2, Sonnet 5.5 `xhigh`), en
paralelo y livianos (CLI y Python). Cada uno entrega las filas de aceptación con su JSON de entrada y la cifra del
oráculo; el coordinador las reproduce antes de escribirlas en el contrato.

## Siguientes pasos

1. Prototipos X56 y X57.
2. Contrato `briefs/10_CONTRATOS_AG.md` (secciones F10, enmiendas E20): tipos v0.10, compuerta, códigos de aviso y de
   error, identidad, reparto de archivos; las secciones de física se cierran con las cifras de X56/X57.
3. Ola 0 (Sonnet `xhigh`): esquema 0.10, tipos, compuerta, stubs `todo!()` y prueba RED.
4. Ola 1 de AG-1 (X54 §9: presión en el motor; luego B̄; web; Python y CLI; verificación), integración y puertas,
   revisión adversarial (agy + Terra), cierre. Luego AG-2.

## Insumos fuera del repositorio

Los 286 modelos de ejemplo de Slide2 9.045 (`~/Documentos/OpenGeoSlide/referencias/slide2-9.045/`) son material con
copyright de Rocscience: sirven para leer entradas exactas, nada de ellos entra al repo, y los casos citan la fuente
original publicada con las cifras del manual público de verificación.
