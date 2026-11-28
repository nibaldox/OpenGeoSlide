# Brief M1-1 E2: Barton-Bandis y curva τ–σ′n (`nonlinear.rs`)

Escritor: **Opus**. Lee primero `briefs/M1_1_comun.md`: sus reglas y sus gates valen aquí.

## Objetivo

Llenar `crates/ogs-core/src/nonlinear.rs` con τ y la tangente de Barton-Bandis (F8.2) y de la curva (F8.3). Los RED de
`crates/ogs-core/tests/m1_nonlinear.rs` tienen que quedar en verde, el lazo tiene que converger en los casos de
referencia y la identidad con la v0.6.0 tiene que seguir en 0 diferencias.

## Contexto

- Worktree `~/archivos/opengeoslide-wt/m1-e2`, rama `m1-e2`, creada desde `m1-integracion`.
- **Contrato:** F8.2, F8.3, F8.6 (Barton-Bandis en residual), F8.8, F8.10 (los avisos), G2, G3 y G6 de F8.14, E18a
  §4 (las pruebas de valor) y E18c (tus firmas).
- **Referencias:** X39 §1 (la derivada ya comprobada contra la numérica), §2.3 (la regla de cSlope, con `archivo:línea`
  en su clon `$TMPDIR/cslope-src`, que se lee y se cita sin copiar) y §5 (los FS del oráculo). También X40 §3.1 (V100 en
  el oráculo) y X43 §3.5 (la tabla de Barton-Choubey).
- **En paralelo**, E1 llena `joints.rs`. Tus pruebas usan Barton-Bandis y la curva como **material**, no como ley de una
  junta: eso lo prueba V1 con E1 y E2 integrados.

## Archivos

**Tuyos:** `crates/ogs-core/src/nonlinear.rs` y `crates/ogs-core/tests/m1_nonlinear.rs`. En el test agregas lo que
pide este brief, sin cambiar las aserciones que heredas.

**Protegidos:** todo lo demás. El lazo (`strength_loop.rs`) es de M1-0E y quedó congelado. Si no converge o no aplica
bien tus tangentes, lo reportas con la evidencia.

## Qué hacer

1. **Barton-Bandis** (F8.2):
   - τ(σ) con el tope de 70°, y con el término de rugosidad nulo para σ ≥ JCS;
   - la tangente cerrada;
   - σ ≤ 0 da (0, 0);
   - la pendiente ≤ 0 da (τ, 0).
2. **La curva** (F8.3):
   - el tramo con la regla de cSlope (en un quiebre, el de la izquierda);
   - la extensión de los tramos extremos;
   - τ ≥ 0;
   - pendiente ≤ 0, c ≥ 0 o la secante;
   - σ ≤ 0 da (max(0, τ(0)), 0).
3. **Lo que el lazo necesita para los avisos de F8.10** (`nonlinear_tension` y `shear_normal_extrapolated`), con la
   interfaz que fijó E18c. Si E18c dejó ese dato en otro lado, lo dices.
4. **Pruebas nuevas** en `m1_nonlinear.rs`, además de los RED heredados:
   - **valor:**
     - la tangente de Barton-Bandis de X39 §1 (s = 2,0079 en σ′n = 1 y 0,83642 en σ′n = 1000, con φr 30, JRC 8 y
       JCS 50 000);
     - la tabla de Barton-Choubey de E18a §4 (seis valores con 1e-5 absoluto, y τ(754,81) = 364,79 ± 0,005);
     - la derivada contra la diferencia central en 50 puntos logarítmicos, con 1e-6 relativo;
     - la regla de la secante y la de la pendiente negativa de la curva, en casos armados a mano;
   - **identidades de G2,** ≤ 1e-9 relativo, en talud simple, ACADS 1(a) y uno con agua y sismo, con todos los métodos
     que aplican:
     - JRC = 0 es igual a Mohr-Coulomb(0, φr) en modelos sin tracción;
     - una curva recta es igual a Mohr-Coulomb(c, φ);
     - Barton-Bandis en el estado residual es igual a JRC = 0;
   - **espejo de G3 y unidades de G6,** ≤ 1e-9: un modelo y su espejo, y un modelo en SI y en imperial, con
     Barton-Bandis y con la curva;
   - **V100 contra cSlope,** con la superficie fija: arma V100 en v0.8 con el círculo crítico que da cSlope 0.1.0 para
     Bishop, y otra vez con su polilínea crítica para Janbu. Compara con el FS de cSlope en esa misma superficie,
     |Δ| ≤ 0,5 % (E9b). El FS del oráculo y la superficie los sacas tú con el oráculo y los guardas como fixture con su
     comando. La promoción de V100 con la búsqueda y la política del corpus es de V1;
   - **convergencia:** el número de pasadas en V100 y en un talud con Barton-Bandis. Mídelo e infórmalo; no es una
     aserción.
5. **Determinismo:** la misma salida con y sin `parallel`, en tus modelos.

## Gates

Los del motor de `M1_1_comun.md`, con `CARGO_TARGET_DIR=$TMPDIR/m1-e2-target`. `cargo test` queda en verde, salvo los
RED de `m1_joints.rs`, que son de E1: lístalos.
