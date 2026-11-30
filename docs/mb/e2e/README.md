# Guion e2e de la página de muros (MB-WE)

Recorre «Diseño de muros» (`?herramienta=muros`) en Chrome headless, con el tema claro y con el oscuro:

1. Abre `/`, comprueba que el editor carga y que el enlace «Muros» existe, y lo sigue.
2. FHWA (berlinés): «Calcular», T_H1 = 168,5; exporta el CSV (cabecera de 30 columnas y 46 líneas); guarda, vuelve a
   abrir con el campo de archivo y guarda otra vez: el JSON es igual.
3. Craig (voladizo): FS al volcamiento = 2,58 en la tabla de casos (caso por omisión). S2 (voladizo con sismo): el
   selector «Caso de la figura» cambia la figura; la tabla de casos marca «mín.» en cada FS (tres marcas) y el
   encabezado dice «FS estáticos». Kramer (empuje sísmico): P_AE de k_h = 0,15 = 72,34 y nota de k_v.
   Das (tablestaca): ficha 5,40 y M_máx 209,6.
4. Figuras: `svg[role=img]` con `aria-label` no vacío dentro de `section[data-figures]`; el SVG no es más ancho que su
   contenedor. Capturas de las figuras de la Parte 2 (voladizo, sismo y tablestaca).
5. Borrador inválido (Kramer, k_v = «-»): Calcular, Guardar y los dos exportar quedan deshabilitados, el aviso nombra el
   campo y el bloqueo sobrevive al cambio de pestaña. Corregido el campo, el resultado viejo deja los exportar
   deshabilitados («Recalcula para exportar») hasta recalcular. «Exportar informe (JSON)» descarga `{ document, report }`.
6. Broms (MB-E16 punto 11): FHWA con empuje activo muestra «(MB-19)» y «(MB-20, referencia)»; `broms-sin-activo.ogw.json`
   (`active_pressure: false`) muestra una sola fila «Empotramiento mínimo (Broms sin empuje activo, MB-20)».
7. negative-3-1 (N < 0, `negative-3-1.ogw.json`) a 1440 × 900: calcula, la página no queda en blanco, la figura (o su
   mensaje) está a la vista, y el rótulo que no cabe va a la leyenda bajo la figura.
8. Sin conexión (tras una carga en línea con el service worker activo): `/?herramienta=muros` abre y calcula FHWA.

Integración UX de la fase 0 (MB-F0A), después de los cuatro tipos en cada tema:

9. Confirmación al reemplazar (U-01): con cambios sin guardar, elegir otro ejemplo, cambiar de tipo o abrir un archivo pide
   «Descartar los cambios sin guardar»; «Seguir editando» deja el ejemplo, el tipo y el campo como estaban.
10. Borrador (U-02): el autoguardado escribe `ogs.wall.draft.v1`; al recargar, «Recuperar el borrador» devuelve el valor
    editado (y cuenta como cambio sin guardar); «Descartarlo» quita el aviso.
11. Axe sin violaciones serias ni críticas en berlinés, voladizo, sismo, tablestaca, pestaña JSON, confirmación y aviso de
    recuperación; el barrido sísmico es una región enfocable con nombre (U-09).
12. Subtítulo por tipo («Muro en voladizo · ogs-wall», …; U-14); «Calcular» mide 40 px (U-17).
13. Atajos (U-19): Ctrl+Intro calcula (también con el foco en un campo), Ctrl+S descarga, Ctrl+O abre el selector; los
    botones dicen su atajo en `title`.
14. Pendientes visuales de MB-E16: los códigos del contrato no aparecen como texto (U-13); M_W y P_Av con subíndice;
    «relleno» y «terreno del frente» no cruzan líneas del dibujo; con N ≤ 0, «sin contacto» y sin flecha de N.

Con `b9c291a` fallan las comprobaciones 9 a 14 (y los códigos y subíndices de 1 a 8).

## Cómo correrlo

Desde la raíz del repo, con `apps/web/node_modules` disponible (enlace o `pnpm install`):

```bash
TMPDIR=<carpeta scratch> bash docs/mb/e2e/run.sh
```

- `run.sh` construye la web con `vite build` (y el WASM con `build-wasm.sh` si falta), la sirve con
  `vite preview --config docs/mb/e2e/vite.preview.config.ts` en el puerto `OGS_PORT_PREVIEW` (5195 por omisión,
  `--strictPort`) y corre `muros.mjs`. Sale con el código de `muros.mjs`: 0 si todo pasa.
- `playwright-core` no es una dependencia del repo: se instala fuera, p. ej. `npm i playwright-core` en
  `$TMPDIR/mb-e2e/Q` (o en la carpeta de `OGS_Q`), junto con `axe-core` (para la comprobación de axe; `OGS_AXE` apunta a otro `axe.min.js`). El Chrome es `/usr/bin/google-chrome-stable` (`OGS_CHROME` lo cambia).
- Salida en `OUT` (por omisión `$TMPDIR/mb-e2e`): `muros.log`, `resumen.json` (cada comprobación y los tiempos),
  `build.log`, `preview.log` y las capturas.

Variables: `OGS_PORT_PREVIEW`, `OUT`, `OGS_Q`, `OGS_CHROME`, `OGS_REPO`, `OGS_AXE` y `OGS_MUROS_SIN_CONEXION` (`0` omite la parte sin conexión). `muros.mjs` acepta `OGS_URL` (por omisión
`http://127.0.0.1:5195/`).

## Notas

- `vite.preview.config.ts` apaga el CORS del servidor de preview. Con él activo, `vite preview` responde con
  `Vary: Origin`, el service worker no casa los módulos precacheados sin red y el modo sin conexión falla. No cambia
  la app: solo el servidor del guion.
- La cabecera del CSV (30 columnas) y «46 líneas» cuentan la cabecera y 45 registros de alternativas.
- Ficha y M_máx se comparan con el redondeo del brief (5,40 y 209,6); la página muestra 5,403 y 209,58.
