# Brief M1-1 común: reglas de la ola M1-1

Responde en **español neutro, sin voseo**. Esta sección vale para los cinco escritores de M1-1: E1, E2, V1, W-A y W-B.

## Contexto

- **Contrato normativo:** `briefs/07_CONTRATOS_M1.md`, con las enmiendas E18a (casos y pruebas de valor), E18b (orden de
  la puerta y mensajes) y **E18c** (las firmas congeladas de M1-0E). Lo que diga tu brief no anula el contrato. Si se
  contradicen, detente y repórtalo.
- **Estado de partida:** la rama `m1-integracion` con M1-0E y M1-0W integrados. El motor ya tiene:
  - el formato v0.8, con su validación;
  - la ley de la base y el lazo de σ′n generalizado;
  - la residual completa;
  - la salida y los códigos;
  - los stubs `todo!("M1-E1")` en `crates/ogs-core/src/joints.rs` y `todo!("M1-E2")` en `nonlinear.rs`;
  - los tests RED en `crates/ogs-core/tests/m1_joints.rs` y `m1_nonlinear.rs`.

  La web ya tiene los tipos v0.8, la tabla de versiones, `engine/materialModels.ts` como fuente única, los avisos y el
  motor simulado que rechaza los campos nuevos.
- **Exploración** con `archivo:línea`, en `docs/m1/exploracion/`:
  - X38: anisotropía y juntas;
  - X39: Barton-Bandis, curvas y residual;
  - X40: casos y oráculo;
  - X41: motor;
  - X42: web;
  - X43: SLOPE/W;
  - X44: falla plana de Hoek.
- **Herramientas:**
  - `export TMPDIR=/home/xodla/.hermes/profiles/open-geoslide/cache/scratch`;
  - base de identidad: `$TMPDIR/m1-base/ogs` (v0.6.0). **No la reemplaces**;
  - oráculo: `env -u PYTHONPATH -u PYTHONHOME uv run -q --python 3.13 --no-project --with cslope==0.1.0 --with shapely
    --with jsonschema --with pytest python …`;
  - Python siempre con `env -u PYTHONPATH -u PYTHONHOME`;
  - en la web, `pnpm install --frozen-lockfile --prefer-offline` dentro de tu worktree. No agregues dependencias;
  - puertos: nunca 5180 ni 5181. Cada escritor web usa solo los puertos que indica su brief.

## Reglas

- Trabajas en tu worktree y tu rama, con `CARGO_TARGET_DIR=$TMPDIR/<tu-rama>-target`. Commits con rutas explícitas y
  la identidad del repo. **Sin push, sin tags, sin tocar `main` ni `m1-integracion`.**
- **Solo editas tus archivos propios** (tu brief los lista). Si necesitas cambiar uno ajeno, o una firma congelada en
  E18c, detente y pídelo con la razón: el coordinador decide con una enmienda.
- Los tests RED que heredas se ponen en verde **sin cambiar sus aserciones**. Si una aserción te parece errónea, lo
  reportas con la cuenta; no la cambias.
- Ningún archivo versionado fuera de `briefs/` lleva la ruta absoluta del home (`/home/…`). Usa `$TMPDIR`, `~` o rutas
  relativas.
- No edites `CHANGELOG.md`: propón tus líneas en el informe.
- Si el contrato es ambiguo o un criterio no se puede cumplir, **detente y repórtalo** con la cita y la evidencia. No
  inventes una regla.
- Un gate que no imprime nada es una falla: revisa el código de salida.

## Gates del motor (E1 y E2; V1 corre los que le tocan)

```bash
cargo fmt --all --check
cargo clippy --workspace --exclude ogs-py --all-targets -- -D warnings
cargo test -p ogs-core --release --no-fail-fast
cargo test -p ogs-core --release --no-fail-fast --features parallel
cargo test -p ogs-core --release --test acceptance -- --nocapture | tail -3
cargo test --workspace --exclude ogs-py --release
cargo build --release -p ogs-cli
env -u PYTHONPATH -u PYTHONHOME uv run -q --python 3.13 --no-project python \
  verification/tools/identity_vs_baseline.py --normalize-version --include-reinforced --include-v05 --with-v06 \
  --include-v06 --base $TMPDIR/m1-base/ogs --new $CARGO_TARGET_DIR/release/ogs --out $TMPDIR/<tu-rama>-identity
```

La identidad tiene que dar **0 diferencias**, en el modo normal y en la variante `@0.8`.

## Informe final (todos)

- los commits (hash y mensaje) y los archivos tocados;
- la salida resumida de cada gate, con las cifras;
- lo que quedó sin hacer y por qué;
- las ambigüedades que encontraste, con la cita;
- las líneas propuestas para el CHANGELOG.
