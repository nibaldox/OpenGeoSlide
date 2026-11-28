# M1-2: cifras medidas por el coordinador

Todas se midieron en `m1-integracion` con el motor de la v0.8 (el motor no cambia desde `894d022`). Úsalas tal cual. Si
necesitas una cifra que no está aquí, mídela tú con el comando que corresponda y cita el comando en el informe; no la
estimes.

## Compuertas (árbol `b0fcc72`; la web, en `614a045`)

| Compuerta | Resultado |
|---|---|
| `cargo fmt` y `cargo clippy -D warnings` | sin observaciones |
| `cargo test -p ogs-core --release`, con y sin `--features parallel` | 922 pasan, 0 fallan, 3 ignoradas |
| Aceptación (`--test acceptance`) | 376 checks, 0 fallas |
| CLI | 9 pruebas, 0 fallan |
| `pytest verification` | 1932 pasan, 1 se salta y 1 es una falla esperada estricta (el retenido de la batería M1) |
| Identidad con la v0.6.0 (`identity_vs_baseline.py`) | 0 diferencias en 228 modelos; los 4 modelos con campos v0.8 se saltan |
| `docs/tools/validar_ejemplos.py` | 15 ejemplos y 118 fragmentos, OK (antes de la ola M1-2) |
| Casos publicados (`verification/harness`) | 182 casos, 376 checks, 376 OK; cSlope reproduce 358 de 376 |
| Batería diferencial, bloques anteriores | fase 3a 71 de 71; v0.4 12 de 12; v0.5 58 de 60, con 2 explicados; F3B 41 de 42, con 1 explicado; búsqueda 28 de 28 y fija 28 de 28 |
| Batería diferencial M1 (`--require-m1`) | 66 checks en 18 modelos: 65 OK y 1 retenido |
| Wheel de Python (`pytest crates/ogs-py`) | 373 pasan, 2 se saltan |
| Web, vitest sin motor | 5553 pasan, 496 se saltan |
| Web, vitest con el motor nuevo (`OGS_V07_ENGINE=1 OGS_V08_ENGINE=1`) | 6049 pasan, 0 fallan |
| Web, `tsc --noEmit` y `pnpm build` | sin errores |
| Web, identidades `identity.f3b.mjs`, `identity.v07.mjs` e `identity.v08.mjs` | iguales (f3b y v07, salvo las 15 excepciones ya declaradas en E17f §2) |
| Regresión de la web en Chrome (`run_regression.sh`) | 66 guiones, 1780 OK, 0 FAIL |

## Casos publicados nuevos

| Caso | Qué es | FS de ogs | Publicado | Diferencia |
|---|---|---|---|---|
| V100 | curva τ–σ′n de potencia (Jiang, Baker y Yamagami, 2003, ejemplo 1; corpus de cSlope), círculo, Bishop | 1,6678 | 1,66 | +0,47 % |
| V100-nc | la misma curva, superficie no circular | 1,5589 | 1,56 | −0,07 % |
| ROCPLANE-R0 | falla plana sin grieta (manual de verificación de RocPlane) | 0,8184253889 | 0,8184254 | −1,4·10⁻⁸ |
| ROCPLANE-R1 | falla plana con grieta de tracción y agua (zw = 0,9·z) | 1,0654738169 | 1,0654738 | +1,6·10⁻⁸ |
| COMPOUND-D | *Compound Strength* de GeoStudio, talud hacia la derecha, Morgenstern-Price | 1,8858 | 1,84 | +2,5 % |
| COMPOUND-I | el mismo, talud hacia la izquierda, Morgenstern-Price | 1,0554 | 1,12 | −5,8 % |

- **COMPOUND-I está en `verification/pending/M1/`** (enmienda E18f). ogs queda bajo el publicado, del lado conservador,
  y se acepta con un criterio de un lado: FS ≤ publicado·(1 + 3,45 %) = 1,1586 y FS ≥ 0,9 × 1,12 = 1,008 (E18k §3).
  La causa probable es que la búsqueda de ogs encuentra una superficie más crítica; no está demostrado.
- **Dovela 7 de *Compound*:** τ = 74,989 kPa en ogs frente a 74,987 publicado.
- **V100 contra cSlope**, en el círculo y en la polilínea críticos: ≤ 0,02 %.
- **Los cuatro métodos en *Compound*:**

| Caso | Spencer | Morgenstern-Price | Janbu simplificado | Janbu corregido |
|---|---|---|---|---|
| COMPOUND-D | 1,8631 | 1,8858 | 1,7269 | 1,8709 |
| COMPOUND-I | 1,0393 | 1,0554 | 0,9382 | 1,2127 |

## Batería diferencial M1 contra cSlope 0.1.0

- 18 modelos y 66 checks (33 de búsqueda y 33 de superficie fija; Bishop y Spencer). 65 OK.
- **Barton-Bandis no existe en cSlope.** El conversor (`verification/harness/to_cslope.py`) lo muestrea como una curva
  τ–σ′n; el error de muestreo es ≤ 0,016 %.
- **Juntas con escalón (a = b), enmienda E18g.** Con 50 dovelas el FS salta hasta 1,8 % entre los dos motores, porque
  una dovela en el borde de la ventana (base a 17,975° en ogs y a 18,000° en cSlope) cambia de roca a junta. Es
  sensibilidad a la partición, no una diferencia de ley. Con 200 dovelas en los dos motores, en el círculo fijo:

| Modelo | Método | ogs | cSlope | Diferencia |
|---|---|---|---|---|
| M1-JNT-01 | Bishop | 1,37212 | 1,37158 | +0,04 % |
| M1-JNT-01 | Spencer | 1,40798 | 1,40742 | +0,04 % |
| M1-JNT-02 | Bishop | 2,05172 | 2,05170 | +0,00 % |
| M1-JNT-02 | Spencer | 2,04815 | 2,04813 | +0,00 % |
| M1-JNT-03 (espejo de JNT-01) | Bishop | 1,37212 | 1,37158 | +0,04 % |
| M1-JNT-03 (espejo de JNT-01) | Spencer | 1,40798 | 1,40742 | +0,04 % |
| M1-JNT-04 | Bishop | 0,79861 | 0,79721 | +0,18 % |
| M1-JNT-04 | Spencer | 0,79838 | 0,79655 | +0,23 % |

- **M1-CUR-02, búsqueda con Bishop (E18k §2).** La búsqueda por malla de los dos motores es sensible a la malla en
  este modelo, del orden de ±1 %:
  - con 20 × 20 × 20, ogs da 1,12244 y cSlope 1,10989 (+1,13 %);
  - con 60 × 60 × 60, que es la malla de la batería, ogs da 1,10996 y cSlope 1,11726 (−0,65 %: ogs encuentra un
    círculo más crítico);
  - el mínimo que encuentra cada motor coincide a +0,007 % (1,10996 frente a 1,10989);
  - en el círculo fijo de la batería, ogs da 1,11744 frente a 1,11726 (+0,02 %).
- **El único retenido: M1-BB-02 con Spencer en el círculo fijo** (enmienda E18i), en
  `verification/differential/cases_m1/hold.json`, como falla esperada estricta.
  - Material único Barton-Bandis (φr 30°, JRC 16, JCS 100 kPa). El círculo sale 0,28 m más allá del pie y deja una
    dovela que pesa 5·10⁻⁵ del total, con σ′n = 0,2 kPa, bajo el umbral del tope de 70° (0,316 kPa).
  - La raíz de λ existe (≈ 0,4165), pero esa dovela da ahí Φ/F = 0,156, menor que `min_m_alpha` = 0,2. La
    admisibilidad m_α (E11b) descarta todo λ ≥ 0,40 y Spencer termina en `not_converged` con `no_lambda_root`.
  - Bishop da 1,6624 y Morgenstern-Price 1,6604; cSlope, 1,6626 con Spencer. La búsqueda de Spencer del mismo modelo
    converge en 1,6626, porque su círculo crítico sale después del tope.
  - La regla no se relaja: se endureció en la revisión R3 porque la versión débil admitía raíces espurias (FS +233 %).
    El resultado es una falla explícita, nunca un FS equivocado.

## El ejemplo de demostración

`examples/rajo_estratificado.ogs.json`: Bishop 1,0227 y Spencer 1,0241, con 51 de 51 bases gobernadas por la familia 1.
Está en el selector de ejemplos de la web como «Rajo con juntas», sin comprobaciones publicadas.

## Tiempos (con la máquina cargada; orientativos)

COMPOUND-D con cuatro métodos, 42 s; COMPOUND-I, 34 s; V100-nc, 27 s. COMPOUND-D **sin** juntas tarda lo mismo en la
v0.6.0 (15,4 s) que en el motor nuevo (15,6 s), con el mismo FS: las capacidades nuevas no encarecen los modelos que
no las usan.
