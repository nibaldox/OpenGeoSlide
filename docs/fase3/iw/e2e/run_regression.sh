#!/usr/bin/env bash
# Regresión completa de I-W: todos los guiones de docs/fase2/ux/{u3i,u3m,u3o,u4m,u4p,u5e,u5s,u6d,u6g,u6k}-e2e/ y docs/fase3/{w1e,w1f}/e2e/
# (sin lib.mjs, *explore* ni dbg) contra `vite preview` (5186; w1f_canvas, en 5187 con el gancho de build_hook.sh) más los de docs/fase3/iw/e2e/
# y, desde R2-I2, los recorridos de refuerzos v0.4 de docs/fase3/r2i2/e2e/ (tablestaca anclada, muro TEM, clavos, ida y vuelta 0.4)
# y, desde F3G (I-W), el panel de la grieta y su axe (docs/fase3/g1w1/e2e/g1w1_*.mjs) y el lienzo con el motor real, sin datos simulados
# (docs/fase3/g1w2/e2e/g1w2_*.mjs; necesita OGS_BIN y axe-core en $TMPDIR/x8-ux o w2-e2e)
# y, desde F3G (I-G), la tarjeta del pilote de Ito-Matsui con su axe en claro y oscuro (docs/fase3/g3w/e2e/g3w_*.mjs)
# y, desde R12 (I-G2), el recorrido del pilote de Ito-Matsui en el lienzo (docs/fase3/r12/e2e/r12_*.mjs);
# desde R13, γw por defecto en imperial y «Sin grieta» en Casos y, desde R13 (I-G3), el rótulo del corte de la masa sin grieta de tracción (E15m-15) en el
# lienzo, Casos y el PDF (docs/fase3/r13/e2e/r13_*.mjs);
# (docs/fase2/ux/u2c-e2e/ queda fuera desde CM: sus guiones son anteriores al menú Archivo y fallan igual en la v0.5.1; los cubren
# sus sucesores u3i_u2c_keyboard y u3i_u2c_touch)
# y, desde M1-1, los recorridos de la v0.8 de docs/m1/e2e/m1_*.mjs: el panel (m1_panel_*: Barton-Bandis, curva τ–σ′n, moduladora, juntas, residual
# y estado de resistencia, las cinco capacidades juntas, el ejemplo rajo_estratificado desde el selector, Diagnósticos y axe) y el lienzo (m1_lienzo_*). Sus utilidades (m1_lib.mjs y m1_panel_lib.mjs) no son
# recorridos y quedan fuera. Corren con OGS_V08_ENGINE=1: calculan con el WASM y la CLI del repo, que desde M1-1 conocen la 0.8;
# y la aceptación del bloque UA, 17 comprobaciones (docs/suite-a/e2e/aceptacion_ua.mjs; necesita playwright-core y axe-core en OGS_Q, por defecto
# $TMPDIR/ua1/Q, y deja su json y sus capturas en <registros>/aceptacion_ua.out/).
# y, desde MB-F0B, la herramienta de muros (docs/mb/e2e/muros.mjs con OGS_MUROS_SIN_CONEXION=0: sin su parte sin conexión, que
# necesita el servidor de docs/mb/e2e/run.sh) y la carga diferida del editor (docs/mb/e2e/carga_diferida.mjs)
# y, desde MB-E20 (fase 2, P2-A), el documento único: el talud y el muro bajo la misma cabecera (docs/mb/e2e/documento_unico.mjs)
# y, desde MB-E21 (fase 2, P2-C), el verbo «Calcular» en el talud y en el muro, en claro y oscuro, a 1440 y 390 (docs/mb/e2e/verbo.mjs)
# y, desde MB-E24 (fase 3, P3-T), el puente talud → muro: «Diseñar un muro desde este talud…» con su diálogo de mapeo, «Ir al campo» y el muro creado (docs/mb/e2e/puente.mjs)
# y, desde MB-E28 (fase 3, P3-K), los casos de verificación de muros: el filtro «Taludes | Muros» y los cuatro casos con todos sus checks «Cumple» (docs/mb/e2e/casos_muro.mjs)
# y, desde MB-E27 (fase 3, P3-G), el puente muro → talud: «Revisar la estabilidad global…» con su diálogo, el talud creado, el bloque «Revisión del muro» y la Ayuda (docs/mb/e2e/estabilidad_global.mjs)
# y, desde MB-E31 (fase 3, P3-R2), los datos del puente muro → talud: el selector de k_h, las pilas del berlinés, el agua de la tablestaca y las filas que exceden límites (docs/mb/e2e/muro_talud_datos.mjs)
# y, desde M2-WB, los resultados probabilísticos de la v0.9 (docs/m2/e2e/m2_prob.mjs: la tarjeta contra el CLI, histograma, CDF, sensibilidad y tornado, PDF, CSV, PoF 0,
# Taylor, minería y search_per_sample con su tope y su aviso de costo; claro y oscuro, a 1440 y 390, con axe). Calcula con el WASM y la CLI del repo, que desde M2 conocen la 0.9
# y, desde M2-WC, las correcciones de la revisión RM2 lente U (docs/m2/e2e/m2_wc.mjs: la CDF con conteo 0, los rótulos de FS = 1 con PoF 0, ~50, 99,3 y 100 %, Hoek-Brown con Spencer sin converger,
# la tarjeta sin estadísticos, Taylor en los valores del modelo con taylor_not_at_mean, correlation_achieved, el panel con la media y el CV de la distribución, las tablas desplegadas,
# search_per_sample inválido y durante la medición, ids con espacios; claro y oscuro, a 1440 y 390, con axe). Tope de 600 s como los demás.
# y, desde MB-E33.9 (fase 3, P3-U), el material del muro protegido en el editor de taludes: el panel Materiales de solo lectura y la secuencia de R-E-01 con el modelo del revisor y con un talud desde FHWA (docs/mb/e2e/muro_protegido.mjs)
# y, desde MB-E33.11 (fase 3, P3-W), las rutas de la protección del muro que la revisión RMG (lente Q) dejó sin ejecutar: los tres tipos de muro con origen vivo, DXF, vértices, eliminar, «Nuevo material» con deshacer y rehacer, borrador y los tres casos del diálogo de unidades (docs/mb/e2e/muro_protegido_rutas.mjs)
# y, desde MB-E35 (fase 3, P3-X), el rol explícito del muro (`materials[i].role`, 0.9): el documento del puente lo guarda, el aviso `rigid_wall_crossed` con el n de m del motor en la tabla, Diagnósticos, el PDF y el CSV, el suelo propio de 5000/45 sin bloqueo, el archivo sin rol que lo conserva, los rechazos al abrir y el reductor que no deja quitar ni crear el rol (docs/mb/e2e/muro_rol.mjs; su grupo E usa el servidor del gancho, el de 5187: OGS_URL_HOOK)
# Los puertos son 5186 y 5187 salvo que se fijen OGS_PORT_PREVIEW y OGS_PORT_HOOK (para correrla en otro lado sin pisar la regresión del coordinador).
# Los guiones salen con código 0 aunque fallen: se cuentan las líneas ^FAIL de cada registro y se marcan los que no tienen ^OK.
# Uso: TMPDIR=<scratch> OGS_REPO=<repo> bash docs/fase3/iw/e2e/run_regression.sh <carpeta de registros>
set -u
repo="${OGS_REPO:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)}"
logs="${1:?carpeta de registros}"
mkdir -p "$logs"
cd "$repo"
port_preview="${OGS_PORT_PREVIEW:-5186}"
port_hook="${OGS_PORT_HOOK:-5187}"
export OGS_URL="http://127.0.0.1:$port_preview/" OGS_URL_HOOK="http://127.0.0.1:$port_hook/" OGS_REPO="$repo" OGS_BIN="$repo/target/release/ogs" OGS_FX="$TMPDIR/u6g-fx" OGS_Q="${OGS_Q:-$TMPDIR/ua1/Q}"
# Los dos servidores los lanza quien corre esto (no hay que usar `pnpm exec` en los dos: chocan). 5186: `vite preview` de apps/web/dist;
# 5187: `bash docs/fase3/w1f/e2e/build_hook.sh` y luego `vite preview --outDir $TMPDIR/f3iw-hook-dist --port 5187` (ambos con node_modules/.bin/vite).
for port in "$port_preview" "$port_hook"; do
  curl -fsS -o /dev/null "http://127.0.0.1:$port/" || { echo "FALTA el servidor en el puerto $port (ver el comentario de arriba)" >&2; exit 2; }
done
env -u PYTHONPATH -u PYTHONHOME python3 docs/fase2/ux/u6g-e2e/make_fixtures.py "$OGS_FX" > /dev/null
{
for f in docs/fase2/ux/{u3i,u3m,u3o,u4m,u4p,u5e,u5s,u6d,u6g,u6k}-e2e/*.mjs docs/fase3/w1e/e2e/w1e_*.mjs docs/fase3/w1f/e2e/w1f_canvas.mjs docs/fase3/iw/e2e/iw_*.mjs docs/fase3/r2i2/e2e/r2i2_*.mjs docs/fase3/g1w1/e2e/g1w1_*.mjs docs/fase3/g1w2/e2e/g1w2_*.mjs docs/fase3/g3w/e2e/g3w_*.mjs docs/fase3/r12/e2e/r12_*.mjs docs/fase3/r13/e2e/r13_*.mjs docs/suite-a/e2e/aceptacion_ua.mjs docs/cm/e2e/cm_*.mjs docs/cm/c1w-e2e/cm_*.mjs docs/m1/e2e/m1_*.mjs docs/mb/e2e/muros.mjs docs/mb/e2e/carga_diferida.mjs docs/mb/e2e/documento_unico.mjs docs/mb/e2e/verbo.mjs docs/mb/e2e/puente.mjs docs/mb/e2e/casos_muro.mjs docs/mb/e2e/estabilidad_global.mjs docs/mb/e2e/muro_talud_datos.mjs docs/m2/e2e/m2_prob.mjs docs/m2/e2e/m2_wc.mjs docs/mb/e2e/muro_protegido.mjs docs/mb/e2e/muro_protegido_rutas.mjs docs/mb/e2e/muro_rol.mjs; do
  case "$f" in */lib.mjs|*/m1_lib.mjs|*/m1_panel_lib.mjs|*explore*|*dbg*) continue;; esac
  n=$(basename "$f" .mjs)
  url=$OGS_URL; [ "$n" = w1f_canvas ] && url="http://127.0.0.1:$port_hook/"
  extra=(); [ "$n" = aceptacion_ua ] && extra=(OUT="$logs/aceptacion_ua.out" OGS_LABEL=regresion)
  [ "$n" = muros ] && extra=(OGS_MUROS_SIN_CONEXION=0 OUT="$logs/muros.out")
  case "$n" in m1_*) extra=(OGS_V08_ENGINE=1);; esac
  # muros.mjs ya rozaba los 600 s (588 s en MB-P2Y) y el grupo P del informe PDF lo pasa: 1200 s solo para él.
  # estabilidad_global.mjs pasó los 600 s con los flujos de MB-E33 (679 s en P3-U): el tope lo cortaba en «claro 390».
  to=600; case "$n" in muros|estabilidad_global|muro_protegido|muro_protegido_rutas) to=1200;; esac
  env ${extra[@]+"${extra[@]}"} OGS_URL="$url" timeout "$to" node "$f" > "$logs/$n.log" 2>&1; rc=$?
  ok=$(grep -c "^OK" "$logs/$n.log"); fail=$(grep -c "^FAIL" "$logs/$n.log")
  echo "$n exit=$rc OK=$ok FAIL=$fail"
done
echo ALLDONE
} | tee "$logs/_resumen.txt"
