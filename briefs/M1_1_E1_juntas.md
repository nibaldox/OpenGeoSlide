# Brief M1-1 E1: juntas y moduladora (`joints.rs`)

Escritor: **Fable**. Lee primero `briefs/M1_1_comun.md`: sus reglas y sus gates valen aquí.

## Objetivo

Llenar `crates/ogs-core/src/joints.rs` con la matemática de F8.4 y F8.5:
- la interpolación de la moduladora;
- δ entre la base y una familia;
- la selección de la familia;
- el peso t;
- la combinación de dos tangentes y de dos τ.

Los RED de `crates/ogs-core/tests/m1_joints.rs` tienen que quedar en verde, y la identidad con la v0.6.0 tiene que
seguir en 0 diferencias.

## Contexto

- Worktree `~/archivos/opengeoslide-wt/m1-e1`, rama `m1-e1`, creada desde `m1-integracion`.
- **Contrato:** F8.0 (los dos marcos de ángulo), F8.4, F8.5, F8.8, G2 y G3 de F8.14, E18a §1, §2 y §4 (la prueba de
  valor de la dovela 7) y E18c (tus firmas).
- **Convenciones medidas en el oráculo:** X38 §3 y X40 §3.3 y §3.4. **Del motor:** X41 §1 y §3. `alpha` es positiva
  donde la base sube hacia la cresta (`slicer.rs:22`, `:701-704`, `:726`).
- **En paralelo**, E2 llena `nonlinear.rs` (Barton-Bandis y la curva). Una junta con ley Barton-Bandis o curva llama a
  `nonlinear::…` a través de la plomería de M1-0E. Tus tests usan solo juntas Mohr-Coulomb sobre roca Mohr-Coulomb o
  Hoek-Brown. V1 prueba las juntas no lineales cuando E1 y E2 están integrados.

## Archivos

**Tuyos:** `crates/ogs-core/src/joints.rs` y `crates/ogs-core/tests/m1_joints.rs`. En el test agregas lo que pide este
brief, sin cambiar las aserciones que heredas.

**Protegidos:** todo lo demás. Si una rama de `strength.rs` o del slicer no llama bien a tus funciones, lo reportas
con la evidencia.

## Qué hacer

1. **La moduladora** (F8.4): interpolación lineal, constante fuera de los extremos. El ángulo está en grados del marco
   del deslizamiento.
2. **δ** (F8.5):
   - β = −dip para `right` y +dip para `left`;
   - θb viene de la base de la dovela;
   - el ángulo agudo entre las dos rectas, en `[0°, 90°]`;
   - una prueba para cada cuadrante y para los bordes: 0°, 90°, y rectas paralelas con sentidos opuestos.
3. **La selección:** la familia de menor δ; en un empate, la de menor índice.
4. **t:** cero hasta a, uno desde b, lineal en el medio. Si a = b, es un escalón; δ = a cuenta como junta (F8.5).
5. **La combinación:** tangentes y τ con los pesos (1 − t, t). Para t = 1 la ley es la de la matriz por el camino de
   hoy, y para t = 0 la de la junta (F8.5). Verifica que la plomería lo haga así, y si no, repórtalo.
6. **Pruebas nuevas** en `m1_joints.rs`, además de los RED heredados:
   - **identidades de G2,** ≤ 1e-12 relativo, en talud simple, ACADS 1(a) y uno con agua y sismo, con todos los
     métodos que aplican:
     - la moduladora 1 es igual a no tener moduladora;
     - una moduladora constante m es igual a Mohr-Coulomb(c·m, φ·m);
     - en no drenado, Su·m;
     - una junta igual a la roca es igual a la roca;
     - a = b = 90 es igual a la junta en todas las bases;
   - **espejo de G3,** ≤ 1e-9 relativo: el modelo y su espejo, con `dip_direction` invertida, dan el mismo FS. La
     moduladora no se refleja. Agrega el control negativo: un modelo asimétrico sin invertir `dip_direction` da otro
     FS;
   - **signo:** el modelo de X40 §3.3 (I-5 e I-6), con una ventana de moduladora en α = +16,7°, baja el FS frente a la
     misma ventana en −16,7°;
   - **valor, E18a §4:** la dovela 7 de *Compound*. Hoek-Brown con σci 20 MPa, mi 10, GSI 35 y D 0,9; dos familias
     Mohr-Coulomb; σ′n = 129,79; la base buza 48,5° a la derecha. Tiene que gobernar la familia 1, con t = 0,08333 y
     τ = 74,987 ± 0,01;
   - **la falla plana de E18a §4,** con superficie fija: R1 con la junta en la ventana da 1,0654738 (1e-6 relativo), y
     R1 con la junta fuera da la roca (≤ 1e-9 frente al modelo de un solo material). Los modelos de la v0.6.0 están
     en `$TMPDIR/m1-x44/models/`. Copia lo que necesites como fixture del test y escribe la variante v0.8.
7. **Determinismo:** la misma salida con y sin `parallel`, en los modelos de tus pruebas.

## Gates

Los del motor de `M1_1_comun.md`, con `CARGO_TARGET_DIR=$TMPDIR/m1-e1-target`. `cargo test` queda en verde, salvo los
RED de `m1_nonlinear.rs`, que son de E2: lístalos.
